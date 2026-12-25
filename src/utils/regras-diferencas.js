/** O que mudou entre duas versões: [{ regra, item?, antes, depois }]. Função compara uma a uma; dado para receber, campo a campo. */
const igual = (a, b) => JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b));
/** O banco guarda as chaves do JSON em outra ordem. */
function ordenar(v) {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])]));
  return v;
}
const porItem = { FUNCOES: (l) => Object.fromEntries((l ?? []).map((f) => [f.id, f])), RECEBER: (r) => r ?? {} };
export function diferencas(antes, depois) {
  return [...new Set([...Object.keys(antes), ...Object.keys(depois)])].flatMap((regra) => {
    if (!porItem[regra]) return igual(antes[regra], depois[regra]) ? [] : [{ regra, antes: antes[regra] ?? null, depois: depois[regra] ?? null }];
    const [a, d] = [porItem[regra](antes[regra]), porItem[regra](depois[regra])];
    return [...new Set([...Object.keys(a), ...Object.keys(d)])].filter((item) => !igual(a[item], d[item])).map((item) => ({ regra, item, antes: a[item] ?? null, depois: d[item] ?? null }));
  });
}
