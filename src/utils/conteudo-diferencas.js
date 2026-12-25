/** O que mudou entre dois valores de conteúdo: [{ campo, antes, depois }]. Item com `id` é comparado pelo id, para quem entrou no meio não parecer que mudou tudo. */
const ordenar = (v) => (Array.isArray(v) ? v.map(ordenar) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v);
/** O banco guarda as chaves do JSON em outra ordem. */
export const igual = (a, b) => JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b));
const comId = (l) => l.length > 0 && l.every((x) => x && typeof x === "object" && "id" in x);
const abrir = (v) => (Array.isArray(v) && comId(v) ? Object.fromEntries(v.map((x) => [x.id, x])) : v);
const caixa = (v) => v && typeof v === "object";
export function diferencasDeConteudo(antes, depois, campo = "") {
  if (igual(antes, depois)) return [];
  if (!caixa(antes) || !caixa(depois) || Array.isArray(antes) !== Array.isArray(depois)) return [{ campo, antes: antes ?? null, depois: depois ?? null }];
  // Uma das listas vazia: compara pelo id também.
  const [a, d] = [abrir(antes), abrir(depois)], nomes = [...new Set([...Object.keys(a), ...Object.keys(d)])];
  const mudou = nomes.flatMap((k) => diferencasDeConteudo(a[k], d[k], campo ? `${campo}.${k}` : k));
  return mudou.length ? mudou : [{ campo: campo ? `${campo}.ordem` : "ordem", antes: Object.keys(a), depois: Object.keys(d) }];
}
