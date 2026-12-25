/** Só para desenvolver e testar: nenhum dinheiro se move e o código diz que não tem valor. */
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";
import { indice } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";

const segredo = () => env.PAGAMENTOS_SEGREDO || indice("aviso-do-banco-simulado");
export const assinar = (bruto) => createHmac("sha256", segredo()).update(bruto).digest("hex");

/** O que "o banco" sabe. Os testes trocam `pix` para falhar, demorar ou cair no meio. */
export const simulado = { pix: "pago", cobranca: "ok", envios: [], pixes: new Map(), cobrancas: new Map() };
export function zerarSimulado() { Object.assign(simulado, { pix: "pago", cobranca: "ok", envios: [] }); simulado.pixes.clear(); simulado.cobrancas.clear(); }

export const provedorSimulado = {
  nome: "simulado",
  esperaEquipe: false,
  async criarCobranca({ id, metodo, centavos, descricao }) {
    if (simulado.cobranca === "cair") throw new Error("banco fora do ar");
    if (!simulado.cobrancas.has(id)) simulado.cobrancas.set(id, { situacao: "aberta", centavos, em: null });
    const codigo = `DEMONSTRACAO SEM VALOR ${metodo.toUpperCase()} ${descricao}`;
    return { codigo, qr: metodo === "pix" ? codigo : null };
  },
  consultarCobranca: async (id) => simulado.cobrancas.get(id) ?? { situacao: "aberta", centavos: null, em: null },
  async enviarPix({ id, centavos, tipo, chave }) {
    if (simulado.pix === "cair-antes") throw new Error("banco fora do ar");
    if (!simulado.pixes.has(id)) {
      simulado.envios.push({ id, centavos, tipo, chave });
      const situacao = ["falhou", "enviando"].includes(simulado.pix) ? simulado.pix : "pago";
      simulado.pixes.set(id, { situacao, motivo: situacao === "falhou" ? "O banco não encontrou esta chave Pix." : "", em: agora() });
    }
    if (simulado.pix === "cair-depois") throw new Error("banco fora do ar");
    return simulado.pixes.get(id);
  },
  consultarPix: async (id) => simulado.pixes.get(id) ?? { situacao: "desconhecido", motivo: "", em: null },
  /** Compara em tempo constante: a demora da resposta não conta quanto da assinatura estava certo. */
  lerAviso({ bruto, assinatura = "" }) {
    const [certa, veio] = [Buffer.from(assinar(bruto), "hex"), Buffer.from(/^[0-9a-f]{64}$/i.test(assinatura) ? assinatura : "00".repeat(32), "hex")];
    if (!timingSafeEqual(certa, veio)) throw new AppError(401, "assinatura", "Aviso sem assinatura válida.");
    return JSON.parse(bruto);
  },
};
