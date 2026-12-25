import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo, empresaAtiva, gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { proibido } from "../../utils/app-error.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./avaliacoes.controller.js";
import * as s from "./avaliacoes.schema.js";

const DO_TIPO = { autonomo: [autonomo], gestor: [gestor, empresaAtiva, permite("conta")] };
/** Uma rota para os dois lados: a conta que entrou diz qual das notas é a dela. */
const perfil = (req, res, next) => {
  const passos = DO_TIPO[req.conta.tipo];
  if (!passos) return next(proibido());
  const seguir = (i) => (e) => (e || i === passos.length ? next(e) : passos[i](req, res, seguir(i + 1)));
  seguir(0)();
};
const dono = [autenticar(), contaAtiva, perfil, idempotencia];

export default Router()
  .post("/:id/contestacao", dono, validar(s.contestar), catchAsync(c.criar))
  .delete("/:id/contestacao", dono, validar(s.porId), catchAsync(c.apagar));
