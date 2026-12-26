/** Quem a empresa conhece: favoritos, bloqueados e quem já veio. */
import { QueryTypes } from "sequelize";
import { filtroUnidade } from "../../middlewares/perfil.js";
import { sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { emPartes } from "../../utils/paginar.js";
import { listarAvaliacoes } from "../avaliacoes/avaliacoes-listar.service.js";
import { fotosDePessoas } from "../fotos/foto-endereco.service.js";
import { excluiu } from "../participacao/missao-formato.service.js";
import { fichaDe } from "../missoes/requisitos.service.js";
import { PERFIL_AVALIACOES, SEM_NOME } from "./empresa-pessoas.constants.js";

const consultar = (sql, replacements, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
const tem = (tipo) => `EXISTS (SELECT 1 FROM relacoes r WHERE r.empresa_id = :empresaId AND r.conta_id = a.conta_id AND r.tipo = '${tipo}')`;
/** O coração e o bloqueio são da empresa inteira; quantas vezes veio conta só as unidades que o gestor vê. */
const LISTA = {
  favoritos: { onde: tem("favorito"), ordem: "favorito_em, id" },
  bloqueados: { onde: tem("bloqueado"), ordem: "bloqueado_em, id" },
  vieram: { onde: `NOT ${tem("bloqueado")} AND v.times > 0`, ordem: "last DESC, name, id" },
};
/** O que decide se a pessoa pode reservar, de todas da página em uma consulta. Os mesmos números de `fichaDe`: a tela de publicar conta quantas atendem. */
async function resumosDe(ids) {
  if (!ids.length) return new Map();
  const linhas = await consultar(`SELECT p.conta_id AS id, coalesce(round(avg(p.nota_pessoa), 1), 0)::float8 AS rating, count(*) FILTER (WHERE p.situacao = 'finalizada')::int AS done, count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas,
      (SELECT coalesce(json_agg(c.curso ORDER BY c.em), '[]') FROM cursos_feitos c WHERE c.conta_id = p.conta_id) AS trainings
    FROM participacoes p WHERE p.conta_id IN (:ids) GROUP BY p.conta_id`, { ids });
  return new Map(linhas.map(({ id, faltas, ...l }) => [id, { ...l, presence: l.done + faltas ? Math.round((l.done / (l.done + faltas)) * 100) : null }]));
}
const SEM_RESUMO = { rating: 0, done: 0, trainings: [], presence: null };
export async function listarPessoas(gestor, { tipo, busca, unidade, limite, cursor }) {
  const alcance = filtroUnidade(gestor, unidade);
  const { onde, ordem } = LISTA[tipo];
  const termos = palavras(busca);
  const valores = { ...alcance, limite, cursor, ...Object.fromEntries(termos.map((p, i) => [`palavra${i}`, contem(p)])) };
  const linhas = await consultar(`WITH vindas AS (
      SELECT p.conta_id, count(*)::int AS times, max(m.dia)::text AS last FROM participacoes p JOIN missoes m ON m.id = p.missao_id
      WHERE m.empresa_id = :empresaId ${alcance.unidadeId ? "AND m.unidade_id = :unidadeId" : ""} AND p.situacao IN ('finalizada','analise') GROUP BY p.conta_id
    ), gente AS (
      SELECT a.conta_id AS id, a.nome AS name, coalesce(v.times, 0) AS times, coalesce(v.last, '') AS last, ${tem("favorito")} AS favorite, ${tem("bloqueado")} AS blocked,
        (SELECT criado_em FROM relacoes r WHERE r.empresa_id = :empresaId AND r.conta_id = a.conta_id AND r.tipo = 'favorito') AS favorito_em,
        (SELECT criado_em FROM relacoes r WHERE r.empresa_id = :empresaId AND r.conta_id = a.conta_id AND r.tipo = 'bloqueado') AS bloqueado_em
      FROM autonomos a LEFT JOIN vindas v ON v.conta_id = a.conta_id
      WHERE ${onde} ${termos.map((_, i) => `AND ${semAcentoSql("a.nome")} LIKE :palavra${i}`).join(" ")}
    ) SELECT id, name, times, last, favorite, blocked, (SELECT count(*) FROM gente)::int AS total FROM gente ORDER BY ${ordem} LIMIT :limite OFFSET :cursor`, valores);
  const ids = linhas.map((l) => l.id), [fotos, resumos] = await Promise.all([fotosDePessoas(ids), resumosDe(ids)]);
  const itens = linhas.map(({ total, ...l }) => ({ ...l, ...(resumos.get(l.id) ?? SEM_RESUMO), name: l.name || SEM_NOME, foto: fotos.get(l.id) ?? "", gone: excluiu(l.name) }));
  return emPartes(itens, linhas[0]?.total ?? 0, { limite, cursor });
}
/** Só existe para a loja quem reservou ou trabalhou nela. */
export async function acharConhecida(gestor, contaId, transaction) {
  const alcance = filtroUnidade(gestor);
  const [pessoa] = await consultar(`SELECT a.nome AS name, count(*) FILTER (WHERE p.situacao = 'finalizada')::int AS here, ${tem("favorito")} AS favorite, ${tem("bloqueado")} AS blocked
    FROM autonomos a JOIN participacoes p ON p.conta_id = a.conta_id JOIN missoes m ON m.id = p.missao_id
    WHERE a.conta_id = :contaId AND m.empresa_id = :empresaId ${alcance.unidadeId ? "AND m.unidade_id = :unidadeId" : ""} GROUP BY a.conta_id, a.nome`, { ...alcance, contaId }, transaction);
  if (!pessoa) throw naoExiste("Não encontramos esta pessoa.");
  return pessoa;
}
/** O perfil que a loja abre: trabalho e avaliações. CPF, telefone, endereço e Pix nunca entram. */
export async function verPessoa(gestor, id) {
  const pessoa = await acharConhecida(gestor, id);
  const [ficha, avaliacoes, fotos] = await Promise.all([fichaDe(id), listarAvaliacoes({ contaId: id }, { estrelas: "todas", limite: PERFIL_AVALIACOES }), fotosDePessoas([id])]);
  return {
    id, name: pessoa.name || SEM_NOME, foto: fotos.get(id) ?? "", gone: excluiu(pessoa.name), favorite: pessoa.favorite, blocked: pessoa.blocked, here: pessoa.here,
    done: ficha.feitas, rating: ficha.nota, presence: ficha.presenca, trainings: ficha.cursos, seals: ficha.conquistas,
    // Que a pessoa contestou uma nota é assunto dela com o Ponto União.
    reviews: avaliacoes.itens.map(({ contestacao, ...r }) => r), reviewsTotal: avaliacoes.total,
  };
}
