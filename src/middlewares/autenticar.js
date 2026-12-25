import { lerSessao } from "../features/acesso/sessao.service.js";
import { proibido, semSessao } from "../utils/app-error.js";
import { catchAsync } from "../utils/catch-async.js";
import { COOKIES } from "../utils/cookies.js";

const DO_FRONT = { autonomo: "autonomo", empresa: "gestor", equipe: "equipe" };

/**
 * As duas áreas podem estar abertas no mesmo navegador, cada uma com seu cookie.
 * Rota de uma área diz o tipo; rota comum usa X-Area ou o único cookie que houver.
 */
export const autenticar = (tipo) => catchAsync(async (req, res, next) => {
  const presentes = Object.keys(COOKIES).filter((t) => req.cookies[COOKIES[t]]);
  const quer = tipo || DO_FRONT[req.get("x-area")] || (presentes.length === 1 ? presentes[0] : null);
  const token = req.get("authorization")?.match(/^Bearer (.+)$/)?.[1] || (quer && req.cookies[COOKIES[quer]]);
  const sessao = token && await lerSessao(token);
  if (!sessao || (quer && sessao.conta.tipo !== quer)) throw semSessao();
  req.sessao = sessao;
  req.conta = sessao.conta;
  next();
});

/** Conta desativada entra só para ver o motivo e pedir revisão. */
export const contaAtiva = (req, res, next) => next(req.conta.situacao === "ativa" ? undefined : proibido("Sua conta está desativada.", "conta-desativada"));
