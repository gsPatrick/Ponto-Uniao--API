/** A cada cinco minutos: pergunta ao banco o que ficou sem resposta. Um aviso perdido não deixa nada parado. */
import { Op } from "sequelize";
import { COM_BANCO, provedorDe } from "../../providers/pagamentos/index.js";
import { Repasse } from "../../models/index.js";
import { log } from "../../utils/log.js";
import { agora, daqui } from "../../utils/relogio.js";
import { consulta } from "../faturas/faturas-lista.service.js";
import { conferirComissoes } from "../gateway/comissao.service.js";
import { aplicarCobranca } from "./cobranca-aplicar.service.js";
import { aplicarPix, enviar } from "./pix.service.js";

const POR_VEZ = 100;
const CERTEZA_MIN = 10; // depois disso, o que o banco não acha não existe lá
const PIX_MIN = 2, COBRANCA_MIN = 5; // tempo para a resposta normal chegar antes de perguntar
const BOLETO_FOLGA_DIAS = 3; // o banco avisa o boleto até dois dias úteis depois
/** Só o registro que nasceu em um banco: o manual, a equipe conclui no painel. Pega e marca de uma vez: duas tarefas juntas nunca cuidam da mesma linha. */
const pegar = (tabela, minutos) => consulta(`UPDATE ${tabela.nome} SET atualizado_em = :agora WHERE id IN (
  SELECT id FROM ${tabela.nome} WHERE ${tabela.onde} AND coalesce(provedor, :ambiente) IN (:comBanco) AND atualizado_em < :antes ORDER BY atualizado_em LIMIT ${POR_VEZ} FOR UPDATE SKIP LOCKED) RETURNING id, id_externo AS externo, modo, provedor, credencial_id AS "credencialId"${tabela.extra}`, { ambiente: provedorDe().nome, comBanco: COM_BANCO(), agora: agora(), antes: new Date(agora() - minutos * 6e4) });

async function conferirPix(linha) {
  const { id, externo } = linha, r = await provedorDe(linha).consultarPix(externo);
  // Só reenvia o que o banco garante nunca ter recebido, e com o mesmo id.
  // O que já está na fila da saída não passa na frente: aqui só fica provado que nada foi.
  if (r.situacao === "desconhecido" && linha.espera) return Repasse.update({ tentadoEm: null }, { where: { id, idExterno: externo, tentadoEm: { [Op.lt]: daqui({ minutos: -CERTEZA_MIN }) } } });
  if (r.situacao === "desconhecido") return enviar(await Repasse.findByPk(id));
  return aplicarPix({ ...r, id: externo });
}
async function conferirCobranca(linha) {
  const { externo, vence, espera } = linha, r = await provedorDe(linha).consultarCobranca(externo);
  if (r.situacao !== "aberta") return aplicarCobranca({ ...r, id: externo });
  // Recarga que alguém disse ter pago só sai daqui pela mão da equipe.
  if (espera) return "aberta";
  return new Date(vence).getTime() + BOLETO_FOLGA_DIAS * 864e5 < agora().getTime() ? aplicarCobranca({ id: externo, situacao: "vencida" }) : "aberta";
}
/** Código cancelado ou vencido ainda pode ser pago, e o aviso pode se perder. Olha por alguns dias, de hora em hora. */
const ENCERRADA = "modo = 'automatico' AND codigo <> '' AND situacao IN ('cancelada','vencida','recusada') AND vence_em > CAST(:agora AS timestamptz) - interval '7 days'";
export async function conferirPendentes() {
  const placar = { pix: 0, cobrancas: 0, falhas: 0 };
  const cuidar = async (linhas, fn, campo) => {
    for (const l of linhas) try { await fn(l); placar[campo] += 1; } catch (e) { placar.falhas += 1; log.error({ id: l.id, motivo: e.message }, "conferência com o banco falhou"); }
  };
  await cuidar(await pegar({ nome: "repasses", onde: "situacao = 'enviando' AND (espera_motivo IS NULL OR (tentado_em IS NOT NULL AND espera_motivo <> 'equipe'))", extra: ", espera_motivo AS espera" }, PIX_MIN), conferirPix, "pix");
  await cuidar(await pegar({ nome: "cobrancas", onde: "situacao = 'aberta' AND codigo <> ''", extra: ", vence_em AS vence, fatura_id IS NULL AND informada_em IS NOT NULL AS espera" }, COBRANCA_MIN), conferirCobranca, "cobrancas");
  await cuidar(await pegar({ nome: "cobrancas", onde: ENCERRADA, extra: ", vence_em AS vence, false AS espera" }, 60), conferirCobranca, "cobrancas");
  await conferirComissoes();
  return placar;
}
