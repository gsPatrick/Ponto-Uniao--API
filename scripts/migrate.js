/** npm run migrate | npm run migrate:undo. Cada arquivo roda uma vez, inteiro ou nada. */
import { readdirSync } from "node:fs";
import { sequelize } from "../src/config/database.js";

const pasta = new URL("../migrations/", import.meta.url);
const desfazer = process.argv[2] === "down";
const TRAVA = 726401; // duas APIs subindo juntas não migram ao mesmo tempo

try {
  await sequelize.transaction(async (transaction) => {
    const sql = (texto) => sequelize.query(texto, { transaction });
    await sql(`SELECT pg_advisory_xact_lock(${TRAVA})`);
    await sql("CREATE TABLE IF NOT EXISTS migracoes (nome text PRIMARY KEY, em timestamptz NOT NULL DEFAULT now())");
    const feitas = new Set((await sql("SELECT nome FROM migracoes"))[0].map((m) => m.nome));
    const arquivos = readdirSync(pasta).filter((f) => f.endsWith(".js")).sort();
    const lista = desfazer ? arquivos.filter((f) => feitas.has(f)).slice(-1) : arquivos.filter((f) => !feitas.has(f));
    for (const nome of lista) {
      const m = await import(new URL(nome, pasta));
      await (desfazer ? m.down : m.up)(sql);
      await sequelize.query(desfazer ? "DELETE FROM migracoes WHERE nome = ?" : "INSERT INTO migracoes (nome) VALUES (?)", { replacements: [nome], transaction });
      console.log(`${desfazer ? "desfeita" : "feita"}: ${nome}`);
    }
    if (!lista.length) console.log("Banco em dia.");
  });
} catch (e) {
  console.error("A migração parou, e nada mudou:", e.message);
  process.exitCode = 1;
}
await sequelize.close();
