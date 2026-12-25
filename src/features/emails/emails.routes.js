import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./emails.controller.js";
import * as s from "./emails.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];

/** Em /v1/equipe. Salvar os textos é em PUT /conteudos/emails. */
export default Router()
  .get("/emails", equipe, catchAsync(c.listar))
  .post("/emails/:modelo/previa", equipe, validar(s.previa), catchAsync(c.previa))
  .post("/emails/:modelo/teste", equipe, validar(s.testar), catchAsync(c.testar));
