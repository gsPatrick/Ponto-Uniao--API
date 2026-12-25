/** Turma, inscrição e alerta que nascerem sem dizer a versão ficam com a regra de agora, como as outras tabelas. Antes ficavam com a versão 1. */
const TABELAS = ["turmas", "turma_inscricoes", "alertas"];
export async function up(sql) { for (const t of TABELAS) await sql(`ALTER TABLE ${t} ALTER COLUMN regra_versao SET DEFAULT regra_atual()`); }
export async function down(sql) { for (const t of TABELAS) await sql(`ALTER TABLE ${t} ALTER COLUMN regra_versao SET DEFAULT 1`); }
