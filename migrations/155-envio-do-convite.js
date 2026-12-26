/**
 * `convite_envio`, em gestores: quantas vezes este convite foi enviado. Com o id, refaz o endereço sem guardar o segredo (src/utils/cripto.js).
 * Fica nulo nos convites de antes: o código deles era sorteado, e só reenviando a empresa vê outro endereço.
 */
export async function up(sql) { await sql("ALTER TABLE gestores ADD COLUMN convite_envio integer CHECK (convite_envio > 0)"); }
export async function down(sql) { await sql("ALTER TABLE gestores DROP COLUMN convite_envio"); }
