/** Lê o código do site ao lado, para o contrato: o que a tela usa vem dele, e não de uma lista copiada. */
import { existsSync } from "node:fs";

const PASTA = new URL(process.env.FRONT_PASTA || "../../../Ponto-Uniao--FRONT/", import.meta.url);
if (!existsSync(new URL("lib/rules.js", PASTA))) throw new Error("O site precisa estar ao lado da API (ou em FRONT_PASTA) para conferir o contrato.");
await import(new URL("test/apoio/atalho.mjs", PASTA).href);
const { ligarAparelho } = await import(new URL("test/apoio/aparelho.js", PASTA).href);
ligarAparelho();
export const doFront = (caminho) => import(new URL(caminho, PASTA).href);
