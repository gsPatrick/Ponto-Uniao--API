import { SESSAO_DIAS } from "../config/regras.js";
import { env } from "../config/env.js";

/** Um cookie por área, para as duas ficarem abertas no mesmo navegador. */
export const COOKIES = { autonomo: "ponto_autonomo", gestor: "ponto_empresa", equipe: "ponto_equipe" };
export const PEDIDO = "ponto_pedido";
const base = { httpOnly: true, secure: env.producao, sameSite: "lax", path: "/" };
export const porSessao = (res, tipo, token) => res.cookie(COOKIES[tipo], token, { ...base, maxAge: SESSAO_DIAS * 864e5 });
export const tirarSessao = (res, tipo) => res.clearCookie(COOKIES[tipo], base);
export const porPedido = (res, segredo) => res.cookie(PEDIDO, segredo, { ...base, maxAge: 36e5 });
export const tirarPedido = (res) => res.clearCookie(PEDIDO, base);
