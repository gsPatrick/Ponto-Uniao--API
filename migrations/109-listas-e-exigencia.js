/**
 * O resto das listas: motivos de acerto de horas, entrada negada, ganho e fatura; tipos de gasto; o que a loja oferece; e os nomes das situações de um pedido.
 * Em `documentos`, ligado ou desligado vira exigido, opcional ou desligado. A cópia do dia está em 109-listas-e-exigencia.json.
 * cadastros.conteudo_versao: a exigência é a do dia em que a pessoa começou. Quem já estava no meio fica com a de sempre.
 * empresas.bloqueio_versao: a empresa bloqueada lê o texto do dia em que o bloqueio nasceu. As de hoje ficam com o de sempre.
 * documentos_para_todos: a equipe pede um documento também a quem já foi aprovado, com prazo. A tarefa do servidor faz aos poucos.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const COPIA = readFileSync(new URL("./109-listas-e-exigencia.json", import.meta.url), "utf8"), SOMA = "f527faccbc281696";
if (createHash("sha256").update(COPIA).digest("hex").slice(0, 16) !== SOMA) throw new Error("109-listas-e-exigencia.json mudou. Migração aplicada não muda: use gravarInicial em uma migração nova.");
export async function up(sql) {
  for (const [chave, valor] of Object.entries(JSON.parse(COPIA))) await gravarInicial(sql, chave, valor);
  const [[{ inicial }]] = await sql("SELECT max(versao) FILTER (WHERE inicial) AS inicial FROM conteudos_versoes");
  await sql(`ALTER TABLE cadastros ADD COLUMN conteudo_versao int NOT NULL DEFAULT ${inicial} REFERENCES conteudos_versoes (versao)`);
  await sql("ALTER TABLE cadastros ALTER COLUMN conteudo_versao SET DEFAULT conteudo_atual()");
  await sql("ALTER TABLE empresas ADD COLUMN bloqueio_versao int REFERENCES conteudos_versoes (versao)");
  await sql(`UPDATE empresas SET bloqueio_versao = ${inicial} WHERE situacao = 'bloqueada' OR bloqueio_origem IS NOT NULL`);
  await sql(`CREATE TABLE documentos_para_todos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), area text NOT NULL CHECK (area IN ('autonomo','empresa')), tipo text NOT NULL, motivo text NOT NULL, ate date NOT NULL,
    conteudo_versao int NOT NULL DEFAULT conteudo_atual() REFERENCES conteudos_versoes (versao), pedidos int NOT NULL DEFAULT 0, por uuid NOT NULL REFERENCES contas (id), terminado_em timestamptz,
    criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now())`);
  await sql("CREATE UNIQUE INDEX documentos_para_todos_um ON documentos_para_todos (area, tipo) WHERE terminado_em IS NULL");
}
/** Versão de conteúdo não some. O pedido que cada pessoa já recebeu continua em `documentos`. */
export async function down(sql) {
  await sql("DROP TABLE documentos_para_todos");
  await sql("ALTER TABLE empresas DROP COLUMN bloqueio_versao");
  await sql("ALTER TABLE cadastros DROP COLUMN conteudo_versao");
}
