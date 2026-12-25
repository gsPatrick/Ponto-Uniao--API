/** Todas as rotas da API, lidas dos próprios roteadores: rota nova entra sozinha nos testes. */
import { readFileSync } from "node:fs";
import rotas from "../../src/routes/index.js";

export const NINGUEM = "00000000-0000-4000-8000-000000000000";
/** O Express 5 não guarda o endereço em que cada roteador foi montado: ele vem do texto do arquivo, na mesma ordem. */
const prefixos = [...readFileSync(new URL("../../src/routes/index.js", import.meta.url), "utf8").matchAll(/\.use\("(\/v1[^"]*)", \w+\)/g)].map((m) => m[1]);
export function todasAsRotas() {
  const montados = rotas.stack.filter((c) => c.handle?.stack);
  if (montados.length !== prefixos.length) throw new Error(`${montados.length} roteadores e ${prefixos.length} endereços: confira test/apoio/rotas.js`);
  return montados.flatMap((c, i) => c.handle.stack.filter((x) => x.route).flatMap(({ route }) => Object.keys(route.methods).map((metodo) => ({ metodo, modelo: `${prefixos[i]}${route.path === "/" ? "" : route.path}` }))));
}
/** Troca cada :parte por um valor com o formato certo, que não existe no banco. */
export const endereco = (modelo, valores = {}) => modelo.replace(/:(\w+)/g, (_, nome) => valores[nome] ?? NINGUEM);
