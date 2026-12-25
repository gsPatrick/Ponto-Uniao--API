/** Quais arquivos rodam, em que ordem, e o resultado de todos juntos. */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

/** Carga tem comando próprio: nunca entra junto com os outros. */
const FORA = new Set(["carga", "node_modules"]);
const abrir = (caminho) => readdirSync(caminho, { withFileTypes: true }).flatMap((f) => {
  const inteiro = join(caminho, f.name);
  if (f.isDirectory()) return FORA.has(f.name) ? [] : abrir(inteiro);
  return f.name.endsWith(".test.js") ? [inteiro] : [];
});
/** Sem pedido, tudo dentro de test/. Nome errado é erro: rodar zero testes não pode parecer sucesso. */
export function acharTestes(raiz, pedidos = []) {
  const achados = (pedidos.length ? pedidos : ["test"]).flatMap((p) => {
    const inteiro = resolve(raiz, p);
    if (!existsSync(inteiro)) throw new Error(`Não existe: ${p}`);
    return statSync(inteiro).isDirectory() ? abrir(inteiro) : [inteiro];
  });
  return [...new Set(achados)].sort();
}
/** Os maiores primeiro: assim nenhuma parte termina muito depois das outras. */
export const emOrdem = (arquivos) => arquivos.map((a) => [a, statSync(a).size]).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).map(([a]) => a);

/** A mesma semente dá sempre a mesma ordem: uma falha pode ser repetida. */
export const embaralhar = (arquivos, semente) => arquivos.map((a) => [a, createHash("md5").update(`${semente}${a}`).digest("hex")]).sort((x, y) => (x[1] < y[1] ? -1 : 1)).map(([a]) => a);

/** Falha também: arquivo que não rodou, arquivo sem teste e teste pulado. */
export function resumir({ arquivos, resultados, paradas = [] }) {
  const linhas = [], rodou = new Set(resultados.map((r) => r.arquivo));
  const testes = resultados.flatMap((r) => r.testes.map((t) => ({ ...t, arquivo: r.arquivo })));
  const ruins = testes.filter((t) => !t.ok), pulados = testes.filter((t) => t.pulado).length;
  const problemas = [
    ...paradas.map((p) => `Uma parte parou: ${p}`),
    ...arquivos.filter((a) => !rodou.has(a)).map((a) => `${a} não rodou`),
    ...resultados.filter((r) => !r.testes.length).map((r) => `${r.arquivo} não tem nenhum teste\n${r.resto.slice(-2000)}`),
    ...resultados.filter((r) => r.codigo && r.testes.length && r.testes.every((t) => t.ok)).map((r) => `${r.arquivo} terminou com erro fora dos testes\n${r.resto.slice(-2000)}`),
    ...testes.filter((t) => t.pulado).map((t) => `${t.arquivo}:${t.linha} está pulado: ${t.nome}${t.porque ? ` (${t.porque})` : ""}`),
  ];
  for (const t of ruins) linhas.push(`\n✖ ${t.arquivo}:${t.linha}\n  ${t.nome}\n${t.erro.replace(/^/gm, "    ")}`);
  for (const p of problemas) linhas.push(`\n✖ ${p}`);
  linhas.push(`\n${rodou.size} de ${arquivos.length} arquivos, ${testes.length} testes: ${testes.length - ruins.length - pulados} passaram, ${ruins.length} falharam, ${pulados} pulados`);
  return { texto: linhas.join("\n"), falhou: ruins.length > 0 || problemas.length > 0 };
}
