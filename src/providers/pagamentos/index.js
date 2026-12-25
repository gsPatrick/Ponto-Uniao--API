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
 * Modo `manual`: o que vale em produção hoje. O Ponto União recebe e paga pela própria conta, e a equipe registra no painel.
 *   Daqui não sai dinheiro: a cobrança fica `aberta` e o Pix fica `enviando` até alguém da equipe dizer o que aconteceu.
 * Modo `simulado`: nenhum dinheiro se move e o código diz que não tem valor. É recusado em produção.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env.js";
import { AppError, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { indice } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";

export function modoDe({ producao, PAGAMENTOS_MODO = "simulado" }) {
  if (producao && PAGAMENTOS_MODO === "simulado") throw new Error("PAGAMENTOS_MODO: produção exige manual ou um fornecedor de pagamento");
  return PAGAMENTOS_MODO;
}
/** Quem conclui é uma pessoa: as tarefas automáticas não perguntam, não reenviam e não dão nada como falha. */
export const esperaEquipe = () => modoDe(env) === "manual";
const segredo = () => env.PAGAMENTOS_SEGREDO || indice("aviso-do-banco-simulado");
export const assinar = (bruto) => createHmac("sha256", segredo()).update(bruto).digest("hex");

/** Só no modo simulado: o que "o banco" sabe. Os testes trocam `pix` para falhar, demorar ou cair no meio. */
export const simulado = { pix: "pago", cobranca: "ok", envios: [], pixes: new Map(), cobrancas: new Map() };
export function zerarSimulado() { Object.assign(simulado, { pix: "pago", cobranca: "ok", envios: [] }); simulado.pixes.clear(); simulado.cobrancas.clear(); }

export async function criarCobranca({ id, metodo, centavos, descricao }) {
  if (esperaEquipe()) {
    if (metodo !== "pix") throw naoPermitido("so-pix", "Por enquanto, só dá para pagar por Pix.");
    // Não há código: a chave de quem recebe vem das regras do painel, e pode estar vazia.
    return { codigo: "", qr: null };
  }
  if (simulado.cobranca === "cair") throw new Error("banco fora do ar");
  if (!simulado.cobrancas.has(id)) simulado.cobrancas.set(id, { situacao: "aberta", centavos, em: null });
  const codigo = `DEMONSTRACAO SEM VALOR ${metodo.toUpperCase()} ${descricao}`;
  return { codigo, qr: metodo === "pix" ? codigo : null };
}
export async function consultarCobranca(id) {
  if (esperaEquipe()) return { situacao: "aberta", centavos: null, em: null };
  return simulado.cobrancas.get(id) ?? { situacao: "aberta", centavos: null, em: null };
}
export async function enviarPix({ id, centavos, tipo, chave }) {
  if (esperaEquipe()) return { situacao: "enviando", motivo: "", em: null };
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
  // Nunca "desconhecido": essa resposta manda enviar de novo.
  if (esperaEquipe()) return { situacao: "enviando", motivo: "", em: null };
  return simulado.pixes.get(id) ?? { situacao: "desconhecido", motivo: "", em: null };
}
/** Compara em tempo constante: a demora da resposta não conta quanto da assinatura estava certo. */
export function lerAviso({ bruto, assinatura = "" }) {
  // Sem banco, ninguém tem o que avisar: a porta fica fechada.
  if (esperaEquipe()) throw naoExiste("Este endereço não existe na API.");
  const [certa, veio] = [Buffer.from(assinar(bruto), "hex"), Buffer.from(/^[0-9a-f]{64}$/i.test(assinatura) ? assinatura : "00".repeat(32), "hex")];
  if (!timingSafeEqual(certa, veio)) throw new AppError(401, "assinatura", "Aviso sem assinatura válida.");
  return JSON.parse(bruto);
}
