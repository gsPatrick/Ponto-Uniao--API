import { Auditoria, Contestacao, Empresa, Missao, Participacao, Unidade, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { detalheMissao } from "../participacao/missao-textos.service.js";

const APAGAR = { pessoa: { notaPessoa: null, notaPessoaTexto: "" }, loja: { notaLoja: null, notaLojaTexto: "" } };
/**
 * A equipe responde uma contestação de nota. Aceitar tira a nota e o comentário da conta; o original fica na auditoria.
 * A data da nota continua: quem avaliou já teve a vez, e a missão não volta para "falta avaliar". [EX]
 */
export const decidirNota = (equipe, contestacaoId, { aceita, resposta }, ip = "") => sequelize.transaction(async (transaction) => {
  const pedido = await Contestacao.findOne({ where: { id: contestacaoId, tipo: "nota" }, transaction });
  if (!pedido) throw naoExiste("Não encontramos este pedido.");
  // A mesma trava de quem contesta e de quem retira, na mesma ordem.
  const p = await Participacao.findByPk(pedido.participacaoId, { lock: true, transaction });
  const c = await pedido.reload({ transaction });
  if (c.situacao !== "analise") throw naoPermitido("ja-decidido", "Este pedido não está esperando resposta.");
  const lado = c.empresaId ? "loja" : "pessoa";
  const nota = lado === "loja" ? { estrelas: p.notaLoja, texto: p.notaLojaTexto } : { estrelas: p.notaPessoa, texto: p.notaPessoaTexto };
  await c.update({ situacao: aceita ? "aceita" : "negada", resposta, respondidaEm: agora(), respondidaPor: equipe.id }, { transaction });
  if (aceita) await p.update(APAGAR[lado], { transaction });
  await Auditoria.create({ contaId: equipe.id, acao: aceita ? "nota.retirar" : "nota.manter", alvo: p.id, detalhe: { lado, ...nota, resposta }, ip, em: agora() }, { transaction });
  const m = await Missao.findByPk(p.missaoId, { include: [{ model: Empresa, as: "empresa" }, { model: Unidade, as: "unidade" }], transaction });
  await avisar({
    ...(lado === "loja" ? { empresa: c.empresaId, unidade: m.unidadeId, permissao: "conta" } : { conta: p.contaId }), tipo: "evento", missao: m.id, chave: `nota:${c.id}`,
    titulo: aceita ? "A avaliação foi retirada" : "A avaliação foi mantida", texto: `${detalheMissao(m)}. Veja a resposta ${lado === "loja" ? "em Conta" : "no seu Perfil"}.`,
  }, transaction);
  return { id: c.id, situacao: c.situacao, resposta: c.resposta };
});
