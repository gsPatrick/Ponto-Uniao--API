/** Relator do node:test: uma linha por teste, para o executor juntar as partes sem perder nenhum. */
export const MARCA = "@teste ";

/** O erro de verdade costuma vir embrulhado. */
function motivo(e) {
  const real = e?.cause ?? e;
  // O Sequelize monta a pilha antes de saber o erro: sem isto, a falha do banco aparece só como "Error".
  const dito = String(real?.message || ""), pilha = String(real?.stack || ""), codigo = real?.original?.code ?? real?.parent?.code;
  const inteiro = pilha.includes(dito) ? pilha : `${dito}\n${pilha}`;
  return `${codigo ? `[${codigo}] ` : ""}${inteiro || real || ""}`.split("\n").filter((l) => !/node:internal/.test(l)).slice(0, 40).join("\n");
}
const ligado = (v) => v !== undefined && v !== false;
export default async function* relator(eventos) {
  for await (const { type, data } of eventos) {
    if (type === "test:pass" || type === "test:fail") {
      if (data.details?.type === "suite") continue;
      const ok = type === "test:pass";
      yield `\n${MARCA}${JSON.stringify({ nome: data.name, ok, ms: Math.round(data.details?.duration_ms ?? 0), pulado: ligado(data.skip) || ligado(data.todo), linha: data.line, ...(typeof data.skip === "string" && data.skip && { porque: data.skip }), ...(!ok && { erro: motivo(data.details?.error) }) })}\n`;
    }
    if (type === "test:stdout" || type === "test:stderr") yield data.message;
  }
}
