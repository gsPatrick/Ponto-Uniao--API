/** Pedidos contra a API local, com o tempo de cada um. */
import { randomUUID } from "node:crypto";

export const segredoDe = (tipo, i) => `carga-${tipo}-${i}`;
export function criarCliente(base) {
  const casa = new URL(base);
  if (casa.hostname !== "127.0.0.1") throw new Error("A carga só bate na API deste computador.");
  return async function pedir(tipo, i, metodo, caminho, corpo, saiuEm = performance.now()) {
    let status = 0, dados = null;
    try {
      const r = await fetch(`${base}${caminho}`, { method: metodo, body: corpo && JSON.stringify(corpo), headers: { authorization: `Bearer ${segredoDe(tipo, i)}`, ...(corpo && { "content-type": "application/json" }), ...(metodo !== "GET" && { "idempotency-key": randomUUID() }) } });
      dados = await r.text(); status = r.status;
    } catch { /* sem resposta: fica 0, e conta como erro */ }
    return { status, ms: performance.now() - saiuEm, corpo: dados && /^[[{]/.test(dados) ? JSON.parse(dados) : null, caminho: `${metodo} ${caminho.replace(/[0-9a-f-]{36}/g, ":id")}` };
  };
}
/**
 * Um pedido novo a cada intervalo, sem esperar o anterior voltar, como na vida real.
 * O tempo conta da hora marcada: se a API trava, a fila que se formou aparece na medida.
 */
export async function soltar({ porSegundo, segundos }, fazer) {
  const comeco = performance.now(), total = porSegundo * segundos;
  return Promise.all(Array.from({ length: total }, (_, n) => {
    const hora = comeco + (n * 1000) / porSegundo;
    return new Promise((pronto) => { setTimeout(() => pronto(fazer(n, hora)), Math.max(0, hora - performance.now())); });
  }));
}
const parte = (ordem, p) => (ordem.length ? Math.round(ordem[Math.min(ordem.length - 1, Math.ceil(ordem.length * p) - 1)]) : 0);
export function medir(respostas) {
  const ordem = respostas.map((r) => r.ms).sort((a, b) => a - b), por = {};
  for (const r of respostas) por[r.status] = (por[r.status] ?? 0) + 1;
  const erros = respostas.filter((r) => !r.status || r.status >= 500).length;
  return { pedidos: respostas.length, p50: parte(ordem, 0.5), p95: parte(ordem, 0.95), p99: parte(ordem, 0.99), maior: Math.round(ordem.at(-1) ?? 0), erros: respostas.length ? erros / respostas.length : 0, limitados: por[429] ?? 0, por };
}
