/** Duas horas antes, quem não confirmou perde o lugar. Não é falta. */
import { QueryTypes } from "sequelize";
import { CONFIRMA_ATE_H } from "../../config/regras.js";
import { sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { agora, daqui } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { avisarQueAbriu } from "../missoes/vaga-aberta.service.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";
import { comMissao, dentro, mudar } from "../participacao/participacao.service.js";

const passouDaHora = (m) => m.inicioEm - agora() < CONFIRMA_ATE_H * 36e5;
const tirar = (id) => comMissao(id, async (m, transaction) => {
  // Entre a busca e a trava, a pessoa pode ter confirmado ou a loja, cancelado.
  const saem = m.canceladaEm || !passouDaHora(m) ? [] : m.participacoes.filter((p) => p.situacao === "reservada");
  if (!saem.length) return;
  const lotada = dentro(m).length >= m.vagas;
  for (const p of saem) {
    await mudar(p, { situacao: "perdeu" }, { acao: "sem-confirmacao" }, transaction);
    await avisar({ conta: p.contaId, tipo: "evento", titulo: "Você perdeu o lugar", texto: resumoMissao(m, "Faltou confirmar a presença até 2 horas antes. Não conta como falta."), missao: m.id, chave: `perdeu:${p.id}` }, transaction);
    await avisar({ empresa: m.empresaId, unidade: m.unidadeId, permissao: "missoes", tipo: "desistiu", titulo: `${p.autonomo?.nome ?? "Uma pessoa"} não confirmou`, texto: resumoMissao(m, "O lugar voltou para a lista de vagas."), missao: m.id, chave: `perdeu-loja:${p.id}` }, transaction);
  }
  if (lotada) await avisarQueAbriu(m, transaction);
});
export async function tirarSemConfirmacao() {
  const missoes = await sequelize.query(`SELECT DISTINCT m.id FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE p.situacao = 'reservada' AND m.cancelada_em IS NULL AND m.inicio_em < :limite`, { replacements: { limite: daqui({ minutos: CONFIRMA_ATE_H * 60 }) }, type: QueryTypes.SELECT });
  return cadaUm(missoes, ({ id }) => tirar(id));
}
