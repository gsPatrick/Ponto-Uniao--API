/** A equipe pode recusar um pedido de camiseta, e diz o motivo. A dica recusada também passa a ter motivo. */
const ESTADOS = "'pedida','separada','pronta','entregue','cancelada'";
const trocar = async (sql, estados) => {
  await sql("ALTER TABLE camisetas DROP CONSTRAINT camisetas_estado_check");
  await sql(`ALTER TABLE camisetas ADD CONSTRAINT camisetas_estado_check CHECK (estado IN (${estados}))`);
};
export async function up(sql) {
  await trocar(sql, `${ESTADOS},'recusada'`);
  for (const t of ["camisetas", "dicas"]) await sql(`ALTER TABLE ${t} ADD COLUMN motivo text NOT NULL DEFAULT ''`);
}
export async function down(sql) {
  await sql("UPDATE camisetas SET estado = 'cancelada' WHERE estado = 'recusada'");
  await trocar(sql, ESTADOS);
  for (const t of ["camisetas", "dicas"]) await sql(`ALTER TABLE ${t} DROP COLUMN motivo`);
}
