/**
 * Avaliações recebidas. O mesmo id serve aos dois lados: é o da participação, e o lado diz qual das duas notas ler.
 * lado: { contaId } para as que a pessoa recebeu; { empresaId, unidadeId } para as da loja.
 */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { diaEm } from "../../utils/tempo.js";
import { fotosDePessoas, logosDe } from "../fotos/foto-endereco.service.js";

// Nota 0 da pessoa para a loja quer dizer "agora não": não é avaliação.
const LADO = {
  pessoa: { nota: "p.nota_pessoa", texto: "p.nota_pessoa_texto", de: "p.conta_id = :contaId AND p.nota_pessoa > 0" },
  loja: { nota: "p.nota_loja", texto: "p.nota_loja_texto", de: "m.empresa_id = :empresaId AND p.nota_loja > 0" },
};
const ladoDe = (dono) => {
  const l = dono.empresaId ? LADO.loja : LADO.pessoa;
  return { ...l, de: l.de + (dono.unidadeId ? " AND m.unidade_id = :unidadeId" : "") };
};
const consultar = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

/** { media, total, distribuicao: { 5: n, ..., 1: n } }. `media` é 0 enquanto ninguém avaliou. */
export async function resumoDasNotas(dono) {
  const { nota, de } = ladoDe(dono);
  const linhas = await consultar(`SELECT ${nota} AS estrelas, count(*)::int AS n FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE ${de} GROUP BY 1`, dono);
  const distribuicao = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0, ...Object.fromEntries(linhas.map((l) => [l.estrelas, l.n])) };
  const total = linhas.reduce((t, l) => t + l.n, 0);
  return { media: total ? Math.round((linhas.reduce((t, l) => t + l.estrelas * l.n, 0) / total) * 10) / 10 : 0, total, distribuicao };
}
const verContestacao = (c) => ({ motivo: c.motivo, texto: c.texto, data: diaEm(new Date(c.criado_em)), situacao: c.situacao, resposta: c.resposta });
/** As contestações que valem, por avaliação. Retirada não conta. */
export async function contestacoesDe(dono, ids) {
  if (ids && !ids.length) return new Map();
  const linhas = await consultar(`SELECT participacao_id AS id, motivo, texto, criado_em, situacao, resposta FROM contestacoes
    WHERE tipo = 'nota' AND situacao <> 'retirada' AND ${dono.empresaId ? "empresa_id = :empresaId" : "conta_id = :contaId AND empresa_id IS NULL"} ${ids ? "AND participacao_id IN (:ids)" : ""} ORDER BY criado_em DESC`, { ...dono, ids });
  return new Map(linhas.map((c) => [c.id, verContestacao(c)]));
}
/** Qual avaliação era: aceita, ela sai da lista, e a tela ainda precisa dizer de onde veio a resposta. As estrelas retiradas ficam na auditoria. */
const qualEra = (dono, ids) => consultar(`SELECT p.id, m.funcao AS role, m.dia AS date, e.nome AS place, coalesce(a.nome, '') AS pessoa,
    coalesce(${dono.empresaId ? "p.nota_loja" : "p.nota_pessoa"}, (SELECT (u.detalhe->>'estrelas')::int FROM auditoria u WHERE u.acao = 'nota.retirar' AND u.alvo = p.id::text AND u.detalhe->>'lado' = :lado ORDER BY u.em DESC LIMIT 1), 0) AS stars
  FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id LEFT JOIN autonomos a ON a.conta_id = p.conta_id WHERE p.id IN (:ids)`, { ids, lado: dono.empresaId ? "loja" : "pessoa" });
async function comAvaliacao(dono) {
  const pedidos = [...await contestacoesDe(dono)];
  const era = new Map(pedidos.length ? (await qualEra(dono, pedidos.map(([id]) => id))).map((l) => [l.id, l]) : []);
  return pedidos.map(([id, c]) => { const { role, date, stars, place, pessoa } = era.get(id); return { id, ...c, role, date, stars, ...(dono.empresaId ? { name: pessoa } : { place }) }; });
}
/** `notasContestadas` do front: [{ id, motivo, texto, data, situacao, resposta, role, date, stars, place }]. */
export const notasContestadas = (contaId) => comAvaliacao({ contaId });
export const notasContestadasDaLoja = async ({ empresaId, papel }) => (papel === "dono" ? comAvaliacao({ empresaId }) : []);

const FAIXA = { todas: "", 5: "AND %n = 5", 4: "AND %n = 4", 3: "AND %n <= 3" };
/** `doDono`: quem lê é quem recebeu a nota. A loja que abre o perfil de alguém não fica sabendo que a pessoa contestou. */
export async function listarAvaliacoes(dono, { estrelas, limite, cursor }, { doDono = false } = {}) {
  const { nota, texto, de } = ladoDe(dono);
  const [quando, ultima] = cursor?.split("_") ?? [];
  const faixa = FAIXA[estrelas].replace("%n", nota);
  const [linhas, resumo] = await Promise.all([
    consultar(`SELECT p.id, p.conta_id, m.empresa_id, m.funcao AS role, m.dia AS date, m.inicio_em, ${nota} AS stars, ${texto} AS text, e.nome AS place, coalesce(a.nome, '') AS pessoa
      FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id LEFT JOIN autonomos a ON a.conta_id = p.conta_id
      WHERE ${de} ${faixa} ${cursor ? "AND (m.inicio_em, p.id) < (:quando, :ultima)" : ""} ORDER BY m.inicio_em DESC, p.id DESC LIMIT :mais`, { ...dono, quando, ultima, mais: limite + 1 }),
    resumoDasNotas(dono),
  ]);
  const pagina = linhas.slice(0, limite);
  const [fotos, contestadas] = await Promise.all([
    dono.empresaId ? fotosDePessoas(pagina.map((l) => l.conta_id)) : logosDe(doDono ? pagina.map((l) => l.empresa_id) : []),
    contestacoesDe(dono, doDono ? pagina.map((l) => l.id) : []),
  ]);
  const fim = pagina.at(-1);
  const { 5: cinco, 4: quatro } = resumo.distribuicao;
  return {
    itens: pagina.map((l) => ({
      id: l.id, role: l.role, date: l.date, stars: l.stars, text: l.text, ...(doDono && { contestacao: contestadas.get(l.id) ?? null }),
      ...(dono.empresaId ? { who: l.conta_id, name: l.pessoa || "Pessoa de uma missão antiga", foto: fotos.get(l.conta_id) ?? "" } : { place: l.place, foto: fotos.get(l.empresa_id) ?? "" }),
    })),
    proximo: linhas.length > limite ? `${new Date(fim.inicio_em).toISOString()}_${fim.id}` : null,
    total: { todas: resumo.total, 5: cinco, 4: quatro, 3: resumo.total - cinco - quatro }[estrelas],
    resumo,
  };
}
