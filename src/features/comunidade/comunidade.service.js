import { contar } from "../../middlewares/limite.js";
import { Dica, Reacao, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { ehId } from "../../utils/cursor-chaves.js";
import { emPartes } from "../../utils/paginar.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { DICAS_POR_DIA, TITULO_DA_PESSOA } from "./comunidade.constants.js";
import { verSugestao } from "./mural.service.js";

const doAssunto = (assunto) => (d) => assunto === "todas" || d.about === assunto;
/** Quantas pessoas marcaram cada reação e qual é a minha, em uma consulta cada. */
async function comReacoes(dicas, contaId) {
  const dica = dicas.map((d) => d.id);
  const [somas, minhas] = await Promise.all([
    Reacao.findAll({ where: { dica }, attributes: ["dica", "reacao", [sequelize.fn("count", "*"), "n"]], group: ["dica", "reacao"], raw: true }),
    Reacao.findAll({ where: { dica, contaId }, raw: true }),
  ]);
  const minha = new Map(minhas.map((r) => [r.dica, r.reacao]));
  return dicas.map((d) => ({ ...d, reacoes: { ajudou: 0, usar: 0, faco: 0, ...Object.fromEntries(somas.filter((s) => s.dica === d.id).map((s) => [s.reacao, Number(s.n)])) }, minha: minha.get(d.id) ?? "" }));
}
/** As da equipe primeiro, depois as das pessoas que a equipe publicou, sem dizer de quem são. */
export async function listar({ conta }, { assunto, limite, cursor }) {
  const oficiais = (await conteudoAtual()).dicas.filter(doAssunto(assunto));
  const daEquipe = oficiais.slice(cursor, cursor + limite);
  const { rows, count } = await Dica.findAndCountAll({
    where: { situacao: "publicada", ...(assunto !== "todas" && { assunto }) }, order: [["atualizadoEm", "DESC"], ["id", "ASC"]],
    limit: limite - daEquipe.length, offset: Math.max(0, cursor - oficiais.length),
  });
  const pagina = [...daEquipe, ...rows.map((d) => ({ id: d.id, about: d.assunto, title: TITULO_DA_PESSOA, text: d.texto }))];
  return emPartes(await comReacoes(pagina, conta.id), oficiais.length + count, { limite, cursor });
}
export async function reagir({ conta }, dica, reacao) {
  const existe = (await conteudoAtual()).dicas.some((d) => d.id === dica) || (ehId(dica) && await Dica.count({ where: { id: dica, situacao: "publicada" } }));
  if (!existe) throw naoExiste("Não encontramos esta dica.");
  if (reacao) await Reacao.upsert({ contaId: conta.id, dica, reacao });
  else await Reacao.destroy({ where: { contaId: conta.id, dica } });
  const [{ reacoes, minha }] = await comReacoes([{ id: dica }], conta.id);
  return { id: dica, reacoes, minha };
}
export async function sugerir({ conta }, texto) {
  await contar(`dicas:${conta.id}`, DICAS_POR_DIA, 86400, "Você mandou muitas dicas hoje. Volte amanhã.");
  return verSugestao(await Dica.create({ contaId: conta.id, assunto: "", texto, situacao: "analise" }));
}
/** "Retirar" vale também depois de publicada: a dica continua sendo da pessoa. */
export const retirar = ({ conta }, id) => sequelize.transaction(async (transaction) => {
  if (!(await Dica.destroy({ where: { id, contaId: conta.id }, transaction }))) throw naoExiste("Não encontramos esta dica.");
  await Reacao.destroy({ where: { dica: id }, transaction });
});
