/**
 * Os pontos da Comunidade: um por pessoa em cada publicação ou comentário, nunca no que é dela.
 * Não mudam a Pontuação de 0 a 100 nem o que a pessoa pode reservar.
 */
import { ComunidadeItem, ComunidadePerfil, sequelize } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { consultar } from "./consultar.js";
import { exigirEscrita, sumiu } from "./situacao.service.js";
import { acharItem } from "./ver.service.js";

/** Vale o que está no ar: escondido, retirado, de quem saiu, ou em conversa que sumiu, não conta. Se voltar, conta de novo. */
const NO_AR = (item, perfil) => `${item}.situacao = 'publicada' AND ${perfil}.situacao = 'ativo' AND EXISTS (SELECT 1 FROM contas k WHERE k.id = ${perfil}.conta_id AND k.situacao = 'ativa' AND k.excluida_em IS NULL)`;
const VALE = `${NO_AR("x", "a")} AND (x.pai_id IS NULL OR EXISTS (SELECT 1 FROM comunidade_itens pai JOIN comunidade_perfis d ON d.conta_id = pai.conta_id WHERE pai.id = x.pai_id AND ${NO_AR("pai", "d")}))`;
const RECEBIDOS = "FROM comunidade_pontos r JOIN comunidade_itens x ON x.id = r.item_id JOIN comunidade_perfis a ON a.conta_id = x.conta_id";
/** Map: conta → soma do que as publicações e os comentários dela receberam. */
export async function pontosDe(contas, transaction) {
  if (!contas.length) return new Map();
  const linhas = await consultar(`SELECT x.conta_id AS conta, count(*)::int AS n ${RECEBIDOS} WHERE x.conta_id IN (:contas) AND ${VALE} GROUP BY 1`, { contas: [...new Set(contas)] }, transaction);
  return new Map(linhas.map((l) => [l.conta, l.n]));
}
/** Map: item → { n, meu }. */
export async function pontosDosItens(ids, eu, transaction) {
  if (!ids.length) return new Map();
  const linhas = await consultar("SELECT item_id AS item, count(*)::int AS n, bool_or(conta_id = :eu) AS meu FROM comunidade_pontos WHERE item_id IN (:ids) GROUP BY 1", { ids, eu }, transaction);
  return new Map(linhas.map((l) => [l.item, l]));
}
const resposta = async (id, eu) => { const p = (await pontosDosItens([id], eu)).get(id); return { id, pontos: p?.n ?? 0, meuPonto: p?.meu ?? false }; };
/** Dar pede perfil, para o ponto ser de gente que está na Comunidade. Dar de novo não soma. */
export async function darPonto(conta, id) {
  await sequelize.transaction(async (transaction) => {
    await exigirEscrita(conta, transaction);
    await ComunidadeItem.findByPk(id, { attributes: ["id"], lock: transaction.LOCK.KEY_SHARE, transaction }); // apagado no mesmo instante espera
    const i = await acharItem(conta.id, id, transaction);
    if (i.conta_id === conta.id) throw naoPermitido("comunidade-seu", "Isto é seu. O ponto vem das outras pessoas.");
    if (i.situacao !== "publicada") throw sumiu();
    await sequelize.query("INSERT INTO comunidade_pontos (item_id, conta_id, em) VALUES (:id, :eu, :em) ON CONFLICT DO NOTHING", { replacements: { id, eu: conta.id, em: agora() }, transaction });
  });
  return resposta(id, conta.id);
}
/** Tirar o próprio ponto vale sempre, até com a Comunidade desligada. */
export async function tirarPonto(conta, id) {
  await acharItem(conta.id, id);
  await sequelize.query("DELETE FROM comunidade_pontos WHERE item_id = :id AND conta_id = :eu", { replacements: { id, eu: conta.id } });
  return resposta(id, conta.id);
}
/** O que chegou desde a última visita: { n, onde }. `onde` começa a frase do aviso. */
export async function pontosNovos(contaId) {
  const [l] = await consultar(`SELECT count(*)::int AS n, count(DISTINCT x.id)::int AS itens, bool_and(x.pai_id IS NULL) AS publicacao, max(extract(epoch FROM a.visto_em))::bigint AS visto ${RECEBIDOS} WHERE x.conta_id = :contaId AND r.em > a.visto_em AND ${VALE}`, { contaId });
  return { n: l.n, visto: l.visto, onde: l.itens > 1 ? "O que você escreveu" : l.publicacao ? "Sua publicação" : "Seu comentário" };
}
export const pontosEscritos = (n) => (n === 1 ? "1 ponto" : `${n.toLocaleString("pt-BR")} pontos`);
/** Abrir a Comunidade zera as novidades. */
export const visitar = (conta) => ComunidadePerfil.update({ vistoEm: agora() }, { where: { contaId: conta.id } });
