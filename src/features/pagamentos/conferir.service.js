/** A cada cinco minutos: pergunta ao banco o que ficou sem resposta. Um aviso perdido não deixa nada parado. */
import { consultarCobranca, consultarPix, esperaEquipe } from "../../providers/pagamentos/index.js";
import { Repasse } from "../../models/index.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { consulta } from "../faturas/faturas-lista.service.js";
import { aplicarCobranca } from "./cobranca-aplicar.service.js";
import { aplicarPix, enviar } from "./pix.service.js";

const POR_VEZ = 100;
const PIX_MIN = 2, COBRANCA_MIN = 5; // tempo para a resposta normal chegar antes de perguntar
const BOLETO_FOLGA_DIAS = 3; // o banco avisa o boleto até dois dias úteis depois
/** Pega e marca de uma vez: duas tarefas juntas nunca cuidam da mesma linha. */
const pegar = (tabela, minutos) => consulta(`UPDATE ${tabela.nome} SET atualizado_em = :agora WHERE id IN (
  SELECT id FROM ${tabela.nome} WHERE ${tabela.onde} AND atualizado_em < :antes ORDER BY atualizado_em LIMIT ${POR_VEZ} FOR UPDATE SKIP LOCKED) RETURNING id, id_externo AS externo${tabela.extra}`, { agora: agora(), antes: new Date(agora() - minutos * 6e4) });

async function conferirPix({ id, externo }) {
  const r = await consultarPix(externo);
  // Só reenvia o que o banco garante nunca ter recebido, e com o mesmo id.
  if (r.situacao === "desconhecido") return enviar(await Repasse.findByPk(id));
  return aplicarPix({ ...r, id: externo });
}
async function conferirCobranca({ externo, vence, espera }) {
  const r = await consultarCobranca(externo);
  if (r.situacao !== "aberta") return aplicarCobranca({ ...r, id: externo });
  // Recarga que alguém disse ter pago só sai daqui pela mão da equipe.
  if (espera) return "aberta";
  return new Date(vence).getTime() + BOLETO_FOLGA_DIAS * 864e5 < agora().getTime() ? aplicarCobranca({ id: externo, situacao: "vencida" }) : "aberta";
}
export async function conferirPendentes() {
  const placar = { pix: 0, cobrancas: 0, falhas: 0 };
  if (esperaEquipe()) return placar; // não há banco para perguntar: a equipe conclui no painel
  const cuidar = async (linhas, fn, campo) => {
    for (const l of linhas) try { await fn(l); placar[campo] += 1; } catch (e) { placar.falhas += 1; log.error({ id: l.id, motivo: e.message }, "conferência com o banco falhou"); }
  };
  await cuidar(await pegar({ nome: "repasses", onde: "situacao = 'enviando'", extra: "" }, PIX_MIN), conferirPix, "pix");
  await cuidar(await pegar({ nome: "cobrancas", onde: "situacao = 'aberta' AND codigo <> ''", extra: ", vence_em AS vence, fatura_id IS NULL AND informada_em IS NOT NULL AS espera" }, COBRANCA_MIN), conferirCobranca, "cobrancas");
  return placar;
}
