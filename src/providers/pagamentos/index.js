/**
 * Banco: cobra empresas (Pix e boleto) e paga autônomos (Pix). Ainda não há fornecedor contratado.
 *
 * O `id` é sempre nosso e vai em toda chamada: repetir com o mesmo id não cobra nem paga de novo.
 * criarCobranca   → { codigo, qr }
 * consultarCobranca → { situacao: aberta | paga | vencida | cancelada, centavos, em }
 * enviarPix, consultarPix → { situacao: enviando | pago | falhou | desconhecido, motivo, em }
 *   `desconhecido`: o banco nunca recebeu este id, então dá para enviar.
 * lerAviso        → { tipo: cobranca | pix, id, situacao, centavos, motivo, em }, só com assinatura certa
 *
 * Modo `simulado`: nenhum dinheiro se move e o código diz que não tem valor. É recusado em produção.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";
import { indice } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";

export function modoDe({ producao, PAGAMENTOS_MODO = "simulado" }) {
  if (producao && PAGAMENTOS_MODO === "simulado") throw new Error("PAGAMENTOS_MODO: produção exige um fornecedor de pagamento");
  return PAGAMENTOS_MODO;
}
const segredo = () => env.PAGAMENTOS_SEGREDO || indice("aviso-do-banco-simulado");
export const assinar = (bruto) => createHmac("sha256", segredo()).update(bruto).digest("hex");

/** Só no modo simulado: o que "o banco" sabe. Os testes trocam `pix` para falhar, demorar ou cair no meio. */
export const simulado = { pix: "pago", cobranca: "ok", envios: [], pixes: new Map(), cobrancas: new Map() };
export function zerarSimulado() { Object.assign(simulado, { pix: "pago", cobranca: "ok", envios: [] }); simulado.pixes.clear(); simulado.cobrancas.clear(); }

export async function criarCobranca({ id, metodo, centavos, descricao }) {
  modoDe(env);
  if (simulado.cobranca === "cair") throw new Error("banco fora do ar");
  if (!simulado.cobrancas.has(id)) simulado.cobrancas.set(id, { situacao: "aberta", centavos, em: null });
  const codigo = `DEMONSTRACAO SEM VALOR ${metodo.toUpperCase()} ${descricao}`;
  return { codigo, qr: metodo === "pix" ? codigo : null };
}
export async function consultarCobranca(id) {
  modoDe(env);
  return simulado.cobrancas.get(id) ?? { situacao: "aberta", centavos: null, em: null };
}
export async function enviarPix({ id, centavos, tipo, chave }) {
  modoDe(env);
  if (simulado.pix === "cair-antes") throw new Error("banco fora do ar");
  if (!simulado.pixes.has(id)) {
    simulado.envios.push({ id, centavos, tipo, chave });
    const situacao = ["falhou", "enviando"].includes(simulado.pix) ? simulado.pix : "pago";
    simulado.pixes.set(id, { situacao, motivo: situacao === "falhou" ? "O banco não encontrou esta chave Pix." : "", em: agora() });
  }
  if (simulado.pix === "cair-depois") throw new Error("banco fora do ar");
  return simulado.pixes.get(id);
}
export async function consultarPix(id) {
  modoDe(env);
  return simulado.pixes.get(id) ?? { situacao: "desconhecido", motivo: "", em: null };
}
/** Compara em tempo constante: a demora da resposta não conta quanto da assinatura estava certo. */
export function lerAviso({ bruto, assinatura = "" }) {
  modoDe(env);
  const [certa, veio] = [Buffer.from(assinar(bruto), "hex"), Buffer.from(/^[0-9a-f]{64}$/i.test(assinatura) ? assinatura : "00".repeat(32), "hex")];
  if (!timingSafeEqual(certa, veio)) throw new AppError(401, "assinatura", "Aviso sem assinatura válida.");
  return JSON.parse(bruto);
}
