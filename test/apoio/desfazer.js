/** Volta o banco para antes de uma migração, como `npm run migrate:undo` repetido: da mais nova até ela, sem lista para atualizar. Use dentro de uma transação que se desfaz. */
import { readdirSync } from "node:fs";

const PASTA = new URL("../../migrations/", import.meta.url);
export const daMaisNovaAte = (nomes, alvo) => {
  if (!nomes.includes(alvo)) throw new Error(`Não existe a migração ${alvo}.`);
  return nomes.filter((n) => n.endsWith(".js") && n >= alvo).sort().reverse();
};
export async function desfazerAte(sql, alvo) {
  for (const nome of daMaisNovaAte(readdirSync(PASTA), alvo)) await (await import(new URL(nome, PASTA))).down(sql);
}
