/** A cada cinco segundos: para cada aviso guardado, pergunta à Efí o que aconteceu. O valor e a situação vêm da resposta, nunca do aviso. */
import { Cobranca, Comissao, Repasse } from "../../models/index.js";
import { efiDe } from "../../providers/pagamentos/efi/aberta.js";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { consulta } from "../faturas/faturas-lista.service.js";
import { conferirComissoes } from "../gateway/comissao.service.js";
import { aplicarCobranca } from "./cobranca-aplicar.service.js";
import { conferirDevolucao } from "./devolucao.service.js";
import { aplicarPix } from "./pix.service.js";
import { anotarProblema } from "./problemas.service.js";

const POR_VEZ = 50, VEZES = 10, PRAZO_S = 120; // caiu no meio: outra volta pega depois do prazo
const esperaDe = (tentativas) => Math.min(600, 10 * 2 ** tentativas); // em segundos: 20, 40, 80... até 10 minutos
const pegar = () => consulta(`UPDATE avisos_gateway SET tentativas = tentativas + 1, proxima_em = :prazo, atualizado_em = :agora WHERE id IN (
  SELECT id FROM avisos_gateway WHERE situacao = 'espera' AND proxima_em <= :agora ORDER BY proxima_em, id LIMIT ${POR_VEZ} FOR UPDATE SKIP LOCKED)
  RETURNING id, credencial_id AS "credencialId", tipo, id_externo AS externo, vezes, tentativas`, { agora: agora(), prazo: new Date(+agora() + PRAZO_S * 1000) });
/** `true`: resolvido. `false`: a Efí ainda não sabe, e vale perguntar de novo. */
async function tratar({ tipo, externo, credencialId, tentativas }) {
  if (tipo === "devolucao") {
    const [qual, marca] = externo.split("/"), r = await Repasse.findOne({ where: { modo: "automatico", ...(qual.includes("-") ? { idExterno: qual } : { fimAFim: qual }) } });
    if (r) { await conferirDevolucao(r, marca); return true; }
    if (tentativas < 5) return false; // pode ter chegado antes do aviso de pagamento, que é quem grava o código do banco
    await anotarProblema("devolucao-sem-dono", externo);
    return true;
  }
  if (externo.startsWith("com-")) { await conferirComissoes(externo); return !(await Comissao.count({ where: { idExterno: externo, situacao: "enviando" } })); }
  const campos = { where: { idExterno: externo }, attributes: ["id", "modo", "provedor", "credencialId"] };
  const registro = await (tipo === "pix" ? Repasse : Cobranca).findOne(campos);
  if (registro && registro.modo !== "automatico") return true; // alguém usou o endereço certo com um registro que não é do gateway
  const provedor = registro ? provedorDe(registro) : efiDe({ credencialId });
  if (tipo === "cobranca") {
    const r = await provedor.consultarCobranca(externo);
    if (r.situacao === "aberta") return false;
    if (r.devolvido) await anotarProblema("recarga-devolvida", `${externo}:${r.devolvido}`, { recarga: externo, voltou: r.devolvido }); // a equipe corrige o saldo
    if (registro || r.situacao === "paga") await aplicarCobranca({ ...r, id: externo });
    return true;
  }
  const r = await provedor.consultarPix(externo);
  if (["enviando", "desconhecido"].includes(r.situacao)) return false;
  // Sem registro: a tentativa antiga de um Pix reenviado. Se falhou, acabou. Se foi paga, `aplicarPix` chama a equipe.
  if (registro || r.situacao === "pago") await aplicarPix({ ...r, id: externo });
  return true;
}
/** Só fecha se não chegou outro aviso igual enquanto este era olhado. */
const fechar = (a, situacao, motivo) => consulta(`UPDATE avisos_gateway SET situacao = CASE WHEN vezes = :vezes THEN :situacao ELSE 'espera' END, motivo = :motivo, proxima_em = CASE WHEN vezes = :vezes THEN proxima_em ELSE :agora END, tentativas = CASE WHEN vezes = :vezes THEN tentativas ELSE 0 END, atualizado_em = :agora WHERE id = :id RETURNING id`, { id: a.id, vezes: a.vezes, situacao, motivo, agora: agora() });
const adiar = (a, motivo) => consulta("UPDATE avisos_gateway SET proxima_em = CASE WHEN vezes = :vezes THEN CAST(:proxima AS timestamptz) ELSE :agora END, motivo = :motivo, atualizado_em = :agora WHERE id = :id RETURNING id", { id: a.id, vezes: a.vezes, motivo, agora: agora(), proxima: new Date(+agora() + esperaDe(a.tentativas) * 1000) });
export async function tratarAvisos() {
  const placar = { feitos: 0, esperam: 0 };
  for (const a of await pegar()) {
    let motivo = "sem-novidade", ok = false;
    try { ok = await tratar(a); } catch (e) { motivo = String(e.codigo ?? e.code ?? "erro").slice(0, 60); log.error({ aviso: a.id, motivo: e.message }, "aviso do gateway não foi tratado"); }
    // Desistir do aviso não abandona o registro: a conferência de cinco minutos continua perguntando.
    if (ok || a.tentativas >= VEZES) await fechar(a, ok ? "feito" : "desistiu", ok ? "" : motivo); else await adiar(a, motivo);
    placar[ok ? "feitos" : "esperam"] += 1;
  }
  return placar;
}
