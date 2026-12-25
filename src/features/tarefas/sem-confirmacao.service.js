/** Fechou o prazo da reserva, quem não confirmou perde o lugar e fica suspenso por algumas horas. Não é falta. */
import { QueryTypes } from "sequelize";
import { regrasDe } from "../../config/regras-versoes.js";
import { sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { regraSql } from "../../utils/regra-sql.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { emHoras } from "../missoes/minha-parte.service.js";
import { avisarQueAbriu } from "../missoes/vaga-aberta.service.js";
import { missaoEscrita } from "../participacao/missao-textos.service.js";
import { suspenderPor } from "../suspensao/suspender.service.js";
import { comMissao, dentro, mudar } from "../participacao/participacao.service.js";

const passouDaHora = (m, p) => m.inicioEm - agora() < regrasDe(p.regraVersao, m.funcao).CONFIRMA_ATE_H * 36e5;
const tirar = (id) => comMissao(id, async (m, transaction) => {
  // Entre a busca e a trava, a pessoa pode ter confirmado ou a loja, cancelado.
  const saem = m.canceladaEm ? [] : m.participacoes.filter((p) => p.situacao === "reservada" && passouDaHora(m, p));
  if (!saem.length) return;
  const lotada = dentro(m).length >= m.vagas;
  for (const p of saem) {
    const { CONFIRMA_ATE_H, SUSPENSAO_SEM_CONFIRMAR_H } = regrasDe(p.regraVersao, m.funcao);
    await mudar(p, { situacao: "perdeu" }, { acao: "sem-confirmacao" }, transaction);
    // Um aviso só: o da suspensão já diz que o lugar foi perdido.
    if (SUSPENSAO_SEM_CONFIRMAR_H) await suspenderPor(m, p, { motivo: "sem-confirmar", horas: SUSPENSAO_SEM_CONFIRMAR_H }, transaction);
    else await avisar({ conta: p.contaId, modelo: "perdeu-lugar", dados: { missao: missaoEscrita(m), prazo: emHoras(CONFIRMA_ATE_H) }, missao: m.id, chave: `perdeu:${p.id}` }, transaction);
    await avisar({ empresa: m.empresaId, unidade: m.unidadeId, permissao: "missoes", modelo: "nao-confirmou", dados: { missao: missaoEscrita(m), pessoa: p.autonomo?.nome ?? "Uma pessoa" }, missao: m.id, chave: `perdeu-loja:${p.id}` }, transaction);
  }
  if (lotada) await avisarQueAbriu(m, transaction);
});
export async function tirarSemConfirmacao() {
  const missoes = await sequelize.query(`SELECT m.id FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE p.situacao = 'reservada' AND m.cancelada_em IS NULL AND m.inicio_em < :agora::timestamptz + ${regraSql("CONFIRMA_ATE_H", "p.regra_versao", "m.funcao")} * interval '1 hour' GROUP BY m.id ORDER BY m.inicio_em, m.id`, { replacements: { agora: agora() }, type: QueryTypes.SELECT });
  return cadaUm(missoes, ({ id }) => tirar(id), { segundos: 20 }); // a que começa antes vai primeiro; o resto, na próxima volta
}
