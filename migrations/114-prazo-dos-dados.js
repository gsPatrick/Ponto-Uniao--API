/**
 * pedidos.prazo: até que dia responder um pedido sobre os dados. Fica no pedido, e a troca no painel vale só para os novos.
 * Os que já existem ficam com os 15 dias de sempre, contados do dia em que foram feitos.
 * Em `limites`, entram o prazo e o tamanho do relato de acidente.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const NOVOS = { relatoDeAcidente: 500, prazoDosDados: 15 };
export async function up(sql) {
  await sql("ALTER TABLE pedidos ADD COLUMN prazo date");
  await sql("UPDATE pedidos SET prazo = (criado_em AT TIME ZONE 'America/Sao_Paulo')::date + 15 WHERE grupo = 'lgpd'");
  await sql("ALTER TABLE pedidos ADD CONSTRAINT pedidos_prazo_dos_dados CHECK (grupo <> 'lgpd' OR prazo IS NOT NULL)");
  const [[{ valor }]] = await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'limites' AND inicial ORDER BY versao DESC LIMIT 1");
  await gravarInicial(sql, "limites", { ...valor, ...NOVOS }, "Entram o prazo dos pedidos sobre os dados e o tamanho do relato de acidente");
}
/** Versão de conteúdo não some. */
export async function down(sql) {
  await sql("ALTER TABLE pedidos DROP CONSTRAINT pedidos_prazo_dos_dados");
  await sql("ALTER TABLE pedidos DROP COLUMN prazo");
}
