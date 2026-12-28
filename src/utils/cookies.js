import { env } from "../config/env.js";
import { diasDoCookie } from "./sessao-vale.js";

/** Um cookie por área, para as duas ficarem abertas no mesmo navegador. */
export const COOKIES = { autonomo: "ponto_autonomo", gestor: "ponto_empresa", equipe: "ponto_equipe" };
export const PEDIDO = "ponto_pedido";
export const APARELHO = "ponto_aparelho";
export const CAIXA = "ponto_caixa";
const base = { httpOnly: true, secure: env.producao, sameSite: "lax", path: "/" };
export const porSessao = (res, tipo, token) => res.cookie(COOKIES[tipo], token, { ...base, maxAge: diasDoCookie(tipo) * 864e5 });
export const tirarSessao = (res, tipo) => res.clearCookie(COOKIES[tipo], base);
export const porAparelho = (res, marca) => res.cookie(APARELHO, marca, { ...base, maxAge: 180 * 864e5 });
export const porCaixa = (res, passe, maxAge) => res.cookie(CAIXA, passe, { ...base, maxAge });
export const tirarCaixa = (res) => res.clearCookie(CAIXA, base);
export const porPedido = (res, segredo) => res.cookie(PEDIDO, segredo, { ...base, maxAge: 36e5 });
export const tirarPedido = (res) => res.clearCookie(PEDIDO, base);
