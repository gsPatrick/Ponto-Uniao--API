import { Contestacao, Missao, Participacao, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { conferirLimite, escolher } from "../conteudo/listas.service.js";

const doLado = (quem, participacaoId) => ({ tipo: "nota", participacaoId, ...(quem.gestor ? { empresaId: quem.gestor.empresaId } : { contaId: quem.conta.id, empresaId: null }) });
/** Trava a participação: dois toques em "Enviar" não criam dois pedidos. A avaliação de outra pessoa não existe para quem pergunta. */
async function acharNota({ conta, gestor }, id, transaction) {
  const p = await Participacao.findByPk(id, { lock: true, transaction });
  const m = p && await Missao.findByPk(p.missaoId, { attributes: ["empresaId", "unidadeId"], transaction });
  const minha = p && (gestor ? m.empresaId === gestor.empresaId && (!gestor.unidadeId || gestor.unidadeId === m.unidadeId) : p.contaId === conta.id);
  if (!minha) throw naoExiste("Não encontramos esta avaliação.");
  return p;
}
export const contestar = (quem, id, { motivo: pedido, texto }) => sequelize.transaction(async (transaction) => {
  const { nome: motivo } = await escolher("motivos", quem.gestor ? "notaDaLoja" : "nota", pedido, { campo: "motivo", erro: "Escolha um motivo." }, transaction);
  await conferirLimite("contestacaoDaNota", texto, "texto", transaction);
  const p = await acharNota(quem, id, transaction);
  if (!(quem.gestor ? p.notaLoja : p.notaPessoa)) throw naoExiste("Não encontramos esta avaliação.");
  const antes = await Contestacao.findOne({ where: { ...doLado(quem, id), situacao: ["analise", "aceita", "negada"] }, transaction });
  if (antes) throw conflito("ja-contestada", antes.situacao === "analise" ? "Esta avaliação já está em análise." : "O pedido sobre esta avaliação já foi respondido.");
  const c = await Contestacao.create({ ...doLado(quem, id), contaId: quem.conta.id, motivo, texto, situacao: "analise", resposta: "" }, { transaction });
  return { id, motivo, texto, data: diaEm(c.criadoEm), situacao: c.situacao, resposta: c.resposta };
});
/** Repetir não é erro: o pedido já não está lá. */
export const retirar = (quem, id) => sequelize.transaction(async (transaction) => {
  await acharNota(quem, id, transaction);
  const c = await Contestacao.findOne({ where: { ...doLado(quem, id), situacao: ["analise", "aceita", "negada"] }, transaction });
  if (c && c.situacao !== "analise") throw naoPermitido("ja-respondida", "Este pedido já foi respondido.");
  await c?.update({ situacao: "retirada", respondidaEm: agora() }, { transaction });
});
