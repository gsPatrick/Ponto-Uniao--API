/** O valor da hora antes do adicional. A empresa pode ter escolhido outro, e o arredondamento não deixa achar de volta. Vazio nas antigas: elas usaram a tabela da versão delas. */
export async function up(sql) { await sql("ALTER TABLE missoes ADD COLUMN valor_base_centavos int CHECK (valor_base_centavos > 0)"); }
export async function down(sql) { await sql("ALTER TABLE missoes DROP COLUMN valor_base_centavos"); }
