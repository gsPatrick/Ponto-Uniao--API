/** Documento ou carteira de trabalho com a equipe: enquanto isso, a pessoa não faz reserva nova que dependa dele. Reserva feita não cai. */
import { QueryTypes } from "sequelize";
import { documentoDe } from "../../config/conteudo/documentos.js";
import { sequelize } from "../../models/index.js";
import { diaMes } from "../../utils/calendario.js";
import { naoPermitido } from "../../utils/app-error.js";
import { contaEmVerificacao, semVerificacaoSql } from "../alertas/alertas.service.js";
import { carteiraDe } from "../cursos/carteira.service.js";
import { nomeCurso } from "./missoes.constants.js";

/** [EX] Toda missão depende destes: é com eles que a loja sabe quem chegou. Os outros são opcionais. */
const DE_TODA_MISSAO = ["identidade", "selfie"];
/** Com a equipe, ou devolvido por ela. O que só foi pedido de novo, ainda no prazo, não impede. */
const PARADO = "(d.situacao = 'analise' OR (d.situacao = 'falta' AND d.enviado_em IS NOT NULL))";
/**
 * null, { tipo: "conta" } (em verificação: vale para toda função), { tipo: "documento", doc, name, recusado } ou { tipo: "carteira", funcoes, ate }.
 * A carteira só entra quando é ela que falta: com o curso feito, a função continua liberada.
 */
export async function emAnalise(contaId, falta, transaction) {
  if (await contaEmVerificacao(contaId, transaction)) return { tipo: "conta" };
  const [d] = await sequelize.query(`SELECT d.tipo, d.situacao FROM documentos d WHERE d.conta_id = $contaId AND d.tipo = ANY($tipos::text[]) AND ${PARADO} ORDER BY d.situacao DESC LIMIT 1`, { bind: { contaId, tipos: DE_TODA_MISSAO }, type: QueryTypes.SELECT, transaction });
  if (d) return { tipo: "documento", doc: d.tipo, name: documentoDe("autonomo", d.tipo).name, recusado: d.situacao === "falta" };
  if (!falta.cursos.length) return null;
  const c = await carteiraDe(contaId, transaction);
  const espera = c?.situacao === "analise" && falta.cursos.every((id) => c.funcoes.includes(id));
  return espera ? { tipo: "carteira", funcoes: falta.cursos, ate: c.ate } : null;
}
/** Não é erro da pessoa: a mensagem diz o que falta acontecer. */
export function recusaPorAnalise(a) {
  if (a.tipo === "conta") return naoPermitido("conta-em-verificacao", "Sua conta está em verificação. Por enquanto não dá para reservar. Se precisar, fale com o suporte.", { analise: a });
  if (a.tipo === "carteira") return naoPermitido("carteira-em-analise", `Sua carteira de trabalho está em análise. A resposta sai até ${diaMes(a.ate)}, e aí você reserva missões de ${a.funcoes.map(nomeCurso).join(" e ")}. Se preferir, faça o curso.`, { analise: a });
  if (a.recusado) return naoPermitido("documento-recusado", `${a.name}: precisamos de um novo envio. Depois da aprovação, você volta a reservar.`, { analise: a });
  return naoPermitido("documento-em-analise", `${a.name}: recebemos o novo envio e ele está em análise. Quando for aprovado, você volta a reservar. As reservas que você já tem continuam valendo.`, { analise: a });
}
/** Para avisos de missão aberta: não chama quem ainda não pode reservar. */
export const semAnaliseSql = (conta) => `${semVerificacaoSql(conta)} AND NOT EXISTS (SELECT 1 FROM documentos d WHERE d.conta_id = ${conta} AND d.tipo IN (${DE_TODA_MISSAO.map((t) => `'${t}'`).join(",")}) AND ${PARADO})`;
