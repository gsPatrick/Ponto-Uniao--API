/** npm run test:migracoes. Anota as migrações novas. As que já estavam anotadas nunca são trocadas aqui. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { anotarNovas } from "../test/apoio/banco-de-teste.js";

const lista = fileURLToPath(new URL("../test/apoio/migracoes.json", import.meta.url)), pasta = fileURLToPath(new URL("../migrations/", import.meta.url));
const { novas, somas } = anotarNovas(existsSync(lista) ? JSON.parse(readFileSync(lista, "utf8")) : {}, pasta);
writeFileSync(lista, `${JSON.stringify(somas, null, 2)}\n`);
console.log(novas.length ? `Anotadas: ${novas.join(", ")}` : "Nada novo para anotar.");
