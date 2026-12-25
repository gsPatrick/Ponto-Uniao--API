/** CSV igual ao do front: ponto e vírgula, BOM e CRLF, que o Excel em português abre direto. */
// Apóstrofo na frente do que a planilha leria como fórmula.
const celula = (v) => `"${String(v ?? "").replace(/^(?=[\s]*[=+@\-\t\r])/, "'").replace(/"/g, '""')}"`;
/** Número nosso: sem apóstrofo, para a planilha somar os negativos. */
export class Valor { constructor(centavos) { this.texto = (centavos / 100).toFixed(2).replace(".", ","); } }
export const planilha = (cabecalho, linhas) => `\ufeff${[cabecalho, ...linhas.map((l) => l.map((v) => (v instanceof Valor ? `"${v.texto}"` : celula(v))).join(";"))].join("\r\n")}`;
export const enviarPlanilha = (res, nome, conteudo) => res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}"` }).send(conteudo);
