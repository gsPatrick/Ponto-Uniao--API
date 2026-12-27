/**
 * Os três volumes do painel no teste ligado. Quem chama é api.js, em POST /semear?volume=zero|comum|muitos.
 *   zero    só a conta do admin: a plataforma no primeiro dia
 *   comum   as contas de contas.js
 *   casos   o comum mais o que falta para usar cada botão do painel até o fim (casos-do-admin.js)
 *   muitos  5 mil pessoas, 300 lojas e 40 mil missões de test/carga, com as filas da equipe cheias e nomes no limite
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { modelos as M, SENHA } from "../apoio/index.js";
import { semear } from "../carga/semear.js";
import { TAMANHO } from "../carga/metas.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { semearCasos } from "./casos-do-admin.js";
import { semearContas } from "./contas.js";

// Sem estatística, o banco junta 40 mil missões linha a linha: por isso o enable_nestloop em `muitos`.
export const VOLUMES = {
  async zero() { await M.Conta.create({ tipo: "equipe", email: "admin@exemplo.com", senhaHash: await guardarSenha(SENHA), emailConfirmadoEm: agora(), donoEquipe: true }); },
  comum: semearContas,
  casos: semearCasos,
  async muitos() {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
    try { await c.query("SET enable_nestloop = off"); await semear(c, TAMANHO.cheia); await c.query("SET enable_nestloop = on"); await c.query("UPDATE empresas SET cnpj = '99' || right(cnpj, 12)"); await semearContas(); await encherFilas(c); await c.query("ANALYZE"); } finally { await c.end(); }
  },
};
/** Copia as linhas de uma fila do volume comum, uma por pessoa da carga. troca: { coluna: expressão }, com p.id (a conta) e i (o número). */
async function copiar(c, tabela, quantas, { onde = "true", troca = {}, de = 0 } = {}) {
  const { rows } = await c.query("SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND table_schema = 'public' AND is_generated = 'NEVER' ORDER BY ordinal_position", [tabela]), nomes = rows.map((r) => r.column_name);
  const valor = (n) => troca[n] ?? (n === "id" ? "gen_random_uuid()" : n === "conta_id" ? "p.id" : n === "id_externo" ? "gen_random_uuid()::text" : ["criado_em", "atualizado_em"].includes(n) ? "now() - i * interval '7 minutes'" : `m."${n}"`);
  const r = await c.query(`WITH m AS (SELECT *, row_number() OVER (ORDER BY id) - 1 AS k, count(*) OVER () AS total FROM ${tabela} WHERE ${onde}),
      p AS (SELECT id, row_number() OVER (ORDER BY cpf_indice) AS i FROM contas WHERE cpf_indice LIKE 'carga-%')
    INSERT INTO ${tabela} (${nomes.map((n) => `"${n}"`).join(", ")}) SELECT ${nomes.map(valor).join(", ")} FROM p JOIN m ON m.k = p.i % m.total WHERE p.i > $1 AND p.i <= $2`, [de, de + quantas]);
  if (!r.rowCount) throw new Error(`A fila ${tabela} não tem modelo no volume comum.`);
}
async function encherFilas(c) {
  // Nomes no limite do campo, um em cada sete: o resto é nome de gente.
  await c.query("UPDATE autonomos SET nome = CASE WHEN n % 7 = 0 THEN 'Maria Aparecida dos Santos Albuquerque de Oliveira Montenegro' ELSE (ARRAY['Ana','Bruno','Carla','Davi','Elisa','Fábio','Gil','Helena'])[1 + n % 8] || ' ' || (ARRAY['Souza','Lima','Nunes','Prado','Reis','Dias','Moraes'])[1 + n % 7] END FROM (SELECT conta_id AS q, row_number() OVER (ORDER BY conta_id) AS n FROM autonomos JOIN contas ON contas.id = conta_id WHERE cpf_indice LIKE 'carga-%') x WHERE conta_id = q");
  const enviado = "now() - i * interval '7 minutes'";
  await copiar(c, "documentos", 800, { onde: "situacao = 'analise'", troca: { enviado_em: enviado } });
  await copiar(c, "carteiras", 300, { onde: "situacao = 'analise'", troca: { enviada_em: enviado } });
  await copiar(c, "pedidos", 900, { onde: "situacao = 'enviado'", troca: { espera_desde: enviado } });
  await copiar(c, "alertas", 200, { onde: "situacao = 'aberto'", troca: { aberto_em: enviado }, de: 1000 });
  await copiar(c, "camisetas", 700, { onde: "estado = 'pedida'" });
  await copiar(c, "dicas", 400, { onde: "situacao = 'analise'" });
  await copiar(c, "comunidade_perfis", 400, { onde: "situacao <> 'parado'" });
  await copiar(c, "comunidade_itens", 400, { onde: "situacao = 'analise'" });
  await copiar(c, "repasses", 2000, { onde: "situacao = 'enviando' AND modo = 'manual' AND tipo = 'semanal'", troca: { centavos: "8000 + i * 37" } });
  await copiar(c, "repasses", 300, { onde: "situacao = 'falhou'", de: 2000 });
  await copiar(c, "repasses", 300, { onde: "situacao = 'enviando' AND tipo = 'antecipado'", de: 2300, troca: { fim_a_fim: "NULL" } });
  // Cadastros esperando, cada um com a conta dele
  await c.query("INSERT INTO contas (tipo, email, senha_hash, email_confirmado_em, cpf_indice) SELECT 'autonomo', 'cadastro' || i || '@exemplo.com', 'x', now(), 'fila-' || i FROM generate_series(1, 500) i");
  const { rows } = await c.query("SELECT column_name AS n FROM information_schema.columns WHERE table_name = 'cadastros' AND table_schema = 'public' ORDER BY ordinal_position"), v = { conta_id: "p.id", cnpj: "NULL", enviado_em: "now() - i * interval '11 minutes'" };
  await c.query(`WITH m AS (SELECT k.* FROM cadastros k JOIN contas x ON x.id = k.conta_id WHERE x.email = 'nova@exemplo.com'), p AS (SELECT id, row_number() OVER (ORDER BY email) AS i FROM contas WHERE cpf_indice LIKE 'fila-%')
    INSERT INTO cadastros (${rows.map((r) => r.n).join(", ")}) SELECT ${rows.map((r) => v[r.n] ?? `m.${r.n}`).join(", ")} FROM p CROSS JOIN m`);
  // Recargas para conferir, saldo acabando e o dia de hoje cheio, com gente que não chegou
  await c.query(`WITH m AS (SELECT * FROM cobrancas WHERE situacao = 'aberta' AND informada_em IS NOT NULL LIMIT 1), u AS (SELECT u.id, u.empresa_id, row_number() OVER (ORDER BY u.id) AS i FROM unidades u JOIN empresas e ON e.id = u.empresa_id WHERE e.cnpj LIKE '990000%')
    INSERT INTO cobrancas (empresa_id, unidade_id, metodo, centavos, codigo, situacao, id_externo, vence_em, pedida_por_nome, informada_em) SELECT u.empresa_id, u.id, m.metodo, 20000 + u.i * 1000, '', 'aberta', gen_random_uuid(), now() + interval '1 day', 'Gestor', now() - u.i * interval '9 minutes' FROM u CROSS JOIN m WHERE u.i <= 300`);
  const lote = randomUUID();
  await c.query(`WITH m AS (SELECT codigo_cifrado FROM missoes LIMIT 1), u AS (SELECT u.id, u.empresa_id, row_number() OVER (ORDER BY u.id) AS i FROM unidades u JOIN empresas e ON e.id = u.empresa_id WHERE e.cnpj LIKE '990000%'),
      n AS (INSERT INTO missoes (empresa_id, unidade_id, funcao, dia, inicio_min, duracao_min, inicio_em, fim_em, fuso, vagas, valor_hora_centavos, endereco, codigo_cifrado, lote, taxa_pct, paga_antes, publicada_por_nome)
        SELECT u.empresa_id, u.id, (ARRAY['caixa','reposicao','estoque','limpeza','padaria'])[1 + (u.i % 5)::int], (now() AT TIME ZONE 'America/Sao_Paulo')::date, h * 60, 240, ((now() AT TIME ZONE 'America/Sao_Paulo')::date + h * interval '1 hour') AT TIME ZONE 'America/Sao_Paulo', ((now() AT TIME ZONE 'America/Sao_Paulo')::date + (h + 4) * interval '1 hour') AT TIME ZONE 'America/Sao_Paulo',
          'America/Sao_Paulo', 4, 2000, 'Rua Exemplo, 100', m.codigo_cifrado, '${lote}', 10, true, 'Gestor' FROM u CROSS JOIN m CROSS JOIN LATERAL (SELECT 6 + (u.i % 13)::int AS h) x RETURNING id),
      o AS (SELECT id, row_number() OVER (ORDER BY id) - 1 AS n FROM n), p AS (SELECT id, row_number() OVER (ORDER BY cpf_indice) - 1 AS i FROM contas WHERE cpf_indice LIKE 'carga-%')
    INSERT INTO participacoes (missao_id, conta_id, situacao) SELECT o.id, p.id, 'confirmada' FROM o CROSS JOIN generate_series(0, 2) k JOIN p ON p.i = o.n * 3 + k`);
}
