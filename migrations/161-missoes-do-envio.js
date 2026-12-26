/**
 * `itens_enviados`, em repasses: as missões do Pix como saíram, guardadas quando o banco devolve uma parte pela primeira vez.
 * A parte que volta sai deste Pix e vai para o próximo; sem a lista de antes, "De onde vem" não soma o valor que foi enviado.
 * Fica nulo nos outros: neles as missões ainda são as do envio. Nos que já tinham devolução, também: a lista de antes não existe mais.
 */
export async function up(sql) { await sql("ALTER TABLE repasses ADD COLUMN itens_enviados jsonb"); }
export async function down(sql) { await sql("ALTER TABLE repasses DROP COLUMN itens_enviados"); }
