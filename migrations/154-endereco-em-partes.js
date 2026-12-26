/**
 * `endereco_partes`, em autonomos: rua, número, complemento, bairro, cidade e estado, cada um no seu campo, como a tela edita.
 * `endereco` continua: é a linha pronta que as outras telas mostram. Quem já tinha só a linha fica com `{}` até salvar de novo.
 */
export async function up(sql) { await sql("ALTER TABLE autonomos ADD COLUMN endereco_partes jsonb NOT NULL DEFAULT '{}'"); }
export async function down(sql) { await sql("ALTER TABLE autonomos DROP COLUMN endereco_partes"); }
