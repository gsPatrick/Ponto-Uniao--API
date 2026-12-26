/**
 * Ler a Comunidade. Uma consulta por lista, com autor, pontos e comentários juntos.
 * Não aparece para mim: quem saiu ou foi parado, conta desativada ou excluída, quem eu bloqueei e quem me bloqueou.
 */
import { Autonomo } from "../../models/index.js";
import { ehId, fazerCursor, lerCursor } from "../../utils/cursor-chaves.js";
import { funcao } from "../../config/funcoes.js";
import { listarConquistas } from "../reputacao/conquistas.service.js";
import { consultar } from "./consultar.js";
import { pontosDe, pontosDosItens } from "./pontos.service.js";
import { PAPEL } from "../fotos/fotos.constants.js";
import { ajustes, exigirLeitura, meuPerfil, situacaoDe, sumiu } from "./situacao.service.js";

const BLOQUEIO = (conta) => `NOT EXISTS (SELECT 1 FROM comunidade_bloqueios b WHERE (b.conta_id = :eu AND b.alvo_id = ${conta}) OR (b.conta_id = ${conta} AND b.alvo_id = :eu))`;
export const APARECE = `p.situacao = 'ativo' AND c.situacao = 'ativa' AND c.excluida_em IS NULL AND ${BLOQUEIO("p.conta_id")}`;
const AUTOR = `p.id AS perfil, p.conta_id AS de, p.nome, (p.mostra->>'pontos')::boolean AS mostra_pontos, p.conta_id = :eu AS meu, CASE WHEN (p.mostra->>'foto')::boolean THEN (SELECT a.id FROM arquivos a WHERE a.conta_id = p.conta_id AND a.papel = '${PAPEL[512]}' AND a.situacao = 'pronto' LIMIT 1) END AS foto_id`;
export const DE = "FROM comunidade_itens i JOIN comunidade_perfis p ON p.conta_id = i.conta_id JOIN contas c ON c.id = i.conta_id";
const autor = (l) => ({ id: l.perfil, nome: l.nome, foto: l.foto_id ? `/v1/comunidade/perfis/${l.perfil}/foto?v=${l.foto_id.slice(0, 8)}` : "", eu: l.meu, pontos: l.mostra_pontos ? l.pontos_dela : null });
/** Põe em cada linha a soma de quem escreveu. */
const comSoma = async (linhas) => { const soma = await pontosDe(linhas.filter((l) => l.mostra_pontos).map((l) => l.de)); return linhas.map((l) => ({ ...l, pontos_dela: soma.get(l.de) ?? 0 })); };
const FORMATO = [(v) => !Number.isNaN(Date.parse(v)), ehId];
const itemVe = (l, pontos) => ({ id: l.id, texto: l.texto, em: l.em.toISOString(), autor: autor(l), pontos: pontos.get(l.id)?.n ?? 0, meuPonto: pontos.get(l.id)?.meu ?? false, ...(l.situacao !== "publicada" && { situacao: l.situacao, ...(l.motivo && { motivo: l.motivo }) }) });

async function comNumeros(linhas, eu) {
  if (!linhas.length) return [];
  const ids = linhas.map((l) => l.id);
  const [prontas, pontos, comentarios] = await Promise.all([
    comSoma(linhas), pontosDosItens(ids, eu), consultar(`SELECT i.pai_id AS item, count(*)::int AS n ${DE} WHERE i.pai_id IN (:ids) AND i.situacao = 'publicada' AND ${APARECE} GROUP BY 1`, { ids, eu }),
  ]);
  return prontas.map((l) => ({ ...itemVe(l, pontos), assunto: l.assunto, foto: l.arquivo_id ? `/v1/comunidade/publicacoes/${l.id}/foto` : "", comentarios: comentarios.find((c) => c.item === l.id)?.n ?? 0 }));
}
/** As mais novas de outras pessoas, para o Início. */
export async function publicacoesDosOutros(eu, limite) {
  const linhas = await consultar(`SELECT ${COLUNAS}, ${AUTOR} ${DE} WHERE i.pai_id IS NULL AND i.situacao = 'publicada' AND i.conta_id <> :eu AND ${APARECE} ORDER BY i.publicado_em DESC, i.id DESC LIMIT :limite`, { eu, limite });
  return (await comNumeros(linhas, eu)).map(({ id, autor: { nome, foto }, texto, em, pontos, comentarios }) => ({ id, autor: { nome, foto }, texto, em, pontos, comentarios }));
}
/** As mais novas primeiro. As minhas que ainda não apareceram, ou saíram, vêm em `minhas`. */
export async function publicacoes(conta, { assunto, perfil, limite, cursor }) {
  await exigirLeitura(conta);
  const depois = lerCursor(cursor, "comunidade", FORMATO), filtro = { eu: conta.id, assunto, perfil, limite: limite + 1, em: depois?.[0], id: depois?.[1] };
  const linhas = await consultar(`SELECT i.id, i.texto, i.assunto, i.arquivo_id, i.situacao, i.motivo, i.publicado_em AS em, to_char(i.publicado_em AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS exato, ${AUTOR} ${DE}
    WHERE i.pai_id IS NULL AND i.situacao = 'publicada' AND ${APARECE} ${assunto ? "AND i.assunto = :assunto" : ""} ${perfil ? "AND p.id = :perfil" : ""} ${depois ? "AND (i.publicado_em, i.id) < (:em::timestamptz, :id::uuid)" : ""}
    ORDER BY i.publicado_em DESC, i.id DESC LIMIT :limite`, filtro);
  const tem = linhas.length > limite, pagina = linhas.slice(0, limite), ultimo = pagina.at(-1);
  return { itens: await comNumeros(pagina, conta.id), proximo: tem ? fazerCursor("comunidade", [ultimo.exato, ultimo.id]) : null };
}
const SOU_EU_OU_APARECE = `(i.conta_id = :eu OR (i.situacao = 'publicada' AND ${APARECE}))`;
const COLUNAS = "i.id, i.texto, i.assunto, i.arquivo_id, i.pai_id, i.situacao, i.motivo, coalesce(i.publicado_em, i.criado_em) AS em";
/** A publicação que esta pessoa pode ver. */
export async function acharPublicacao(contaId, id, transaction) {
  const [l] = await consultar(`SELECT ${COLUNAS}, i.conta_id, ${AUTOR} ${DE} WHERE i.id = :id AND i.pai_id IS NULL AND ${SOU_EU_OU_APARECE}`, { eu: contaId, id }, transaction);
  if (!l) throw sumiu();
  return l;
}
/** Publicação ou comentário que esta pessoa pode ver. Comentário some com a conversa dele. */
export async function acharItem(contaId, id, transaction) {
  const [l] = await consultar(`SELECT ${COLUNAS}, i.conta_id, ${AUTOR} ${DE} WHERE i.id = :id AND ${SOU_EU_OU_APARECE}`, { eu: contaId, id }, transaction);
  if (!l || (l.pai_id && (await acharPublicacao(contaId, l.pai_id, transaction)).situacao !== "publicada")) throw sumiu();
  return l;
}
export async function publicacao(conta, id) {
  await exigirLeitura(conta);
  const [p] = await comNumeros([await acharPublicacao(conta.id, id)], conta.id);
  return p;
}
export async function comentarios(conta, id, { limite, cursor }) {
  await exigirLeitura(conta); await acharPublicacao(conta.id, id);
  const linhas = await consultar(`SELECT ${COLUNAS}, ${AUTOR} ${DE} WHERE i.pai_id = :id AND ${SOU_EU_OU_APARECE} ORDER BY i.criado_em, i.id LIMIT :limite OFFSET :cursor`, { eu: conta.id, id, limite: limite + 1, cursor });
  const pagina = await comSoma(linhas.slice(0, limite)), pontos = await pontosDosItens(pagina.map((l) => l.id), conta.id);
  return { itens: pagina.map((l) => ({ ...itemVe(l, pontos), pai: id })), proximo: linhas.length > limite ? String(cursor + limite) : null };
}
/** O que escrevi e ainda não apareceu, ou saiu, e o que contestei. */
const minhas = (eu) => consultar(`SELECT ${COLUNAS}, (SELECT json_build_object('situacao', x.situacao, 'resposta', x.resposta) FROM comunidade_contestacoes x WHERE x.item_id = i.id) AS contestacao
  FROM comunidade_itens i WHERE i.conta_id = :eu AND i.situacao <> 'publicada' ORDER BY i.criado_em DESC LIMIT 50`, { eu })
  .then((l) => l.map((i) => ({ id: i.id, texto: i.texto, em: i.em.toISOString(), comentario: !!i.pai_id, pai: i.pai_id ?? "", assunto: i.assunto ?? "", foto: i.arquivo_id ? `/v1/comunidade/publicacoes/${i.id}/foto` : "", situacao: i.situacao, motivo: i.motivo, contestacao: i.contestacao })));
const FUNCOES = "SELECT m.funcao AS id, count(*)::int AS n FROM participacoes x JOIN missoes m ON m.id = x.missao_id WHERE x.conta_id = :conta AND x.situacao = 'finalizada' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 6";
/** Só o que a pessoa ligou. Função, sem dizer loja, dia nem quantas vezes. */
async function publico(p) {
  const [funcoes, conquistas] = await Promise.all([
    p.mostra.funcoes ? consultar(FUNCOES, { conta: p.conta_id }) : [],
    p.mostra.conquistas ? Autonomo.findByPk(p.conta_id).then(listarConquistas).then((c) => c.itens.filter((i) => i.ok && !/pix/i.test(`${i.name} ${i.text}`)).map((i) => i.name)) : [],
  ]);
  return { ...autor(p), lugar: p.mostra.lugar ? p.lugar : "", apresentacao: p.apresentacao, funcoes: funcoes.map((f) => ({ id: f.id, nome: funcao(f.id)?.nome ?? f.id })), conquistas };
}
const PERFIL = `SELECT p.conta_id, p.lugar, p.apresentacao, p.mostra, p.situacao, ${AUTOR} FROM comunidade_perfis p JOIN contas c ON c.id = p.conta_id`;
export async function perfilDe(conta, id) {
  await exigirLeitura(conta);
  const [p] = await consultar(`${PERFIL} WHERE p.id = :id AND (p.conta_id = :eu OR (${APARECE}))`, { eu: conta.id, id });
  if (!p) throw sumiu();
  return publico((await comSoma([p]))[0]);
}
/** Tudo o que a tela precisa para abrir: o que posso, o meu perfil e o que espera resposta. */
export async function minhaComunidade(conta) {
  const p = await meuPerfil(conta.id), s = await situacaoDe(conta), dentro = p && p.situacao !== "fora";
  const [bloqueadas, meus, { comFoto }, soma] = await Promise.all([
    consultar("SELECT p.id, p.nome FROM comunidade_bloqueios b JOIN comunidade_perfis p ON p.conta_id = b.alvo_id WHERE b.conta_id = :eu ORDER BY b.em DESC", { eu: conta.id }), minhas(conta.id), ajustes(), pontosDe([conta.id]),
  ]);
  const parado = dentro && p.situacao === "parado";
  return {
    pode: parado && s.pode === "publicar" ? "ler" : s.pode, porque: s.porque || (parado ? p.motivo || "Por enquanto, você só pode ler a Comunidade." : ""), comFoto, entrou: !!dentro, pontos: soma.get(conta.id) ?? 0,
    perfil: p ? { id: p.id, nome: p.nome, lugar: p.lugar, apresentacao: p.apresentacao, mostra: p.mostra } : null, minhas: meus, bloqueadas,
  };
}
