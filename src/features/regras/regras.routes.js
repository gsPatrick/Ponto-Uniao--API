import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./regras.controller.js";
import * as s from "./regras.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];

/** Em /v1/equipe. Sem Idempotency-Key ao publicar: o corpo pode levar a senha. Repetir não cria outra versão, por causa da `base`. */
export default Router()
  .get("/regras", equipe, catchAsync(c.ver))
  .post("/regras", equipe, validar(s.publicar), catchAsync(c.publicar))
  .post("/regras/previa", equipe, validar(s.previa), catchAsync(c.previa))
  .get("/regras/historico", equipe, validar(s.historico), catchAsync(c.historico))
  .get("/regras/versoes/:versao", equipe, validar(s.porVersao), catchAsync(c.versao));
/** Em /v1/regras: autônomo e empresa, cada um com as suas. */
export const minhasRoutes = Router()
  .get("/", autenticar(), catchAsync(c.minhas))
  .get("/:versao", autenticar(), validar(s.porVersao), catchAsync(c.minhas));
