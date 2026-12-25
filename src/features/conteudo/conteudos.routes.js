import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./conteudos.controller.js";
import * as s from "./conteudos.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];

/** Em /v1/equipe. Sem Idempotency-Key ao salvar: o corpo pode levar a senha. Repetir não cria outra versão, por causa da `base`. */
export default Router()
  .get("/conteudos", equipe, catchAsync(c.listar))
  .get("/conteudos/campos", equipe, catchAsync(c.campos))
  .get("/conteudos/historico", equipe, validar(s.historico), catchAsync(c.historico))
  .get("/conteudos/:chave", equipe, validar(s.porChave), catchAsync(c.ver))
  .put("/conteudos/:chave", equipe, validar(s.trocar), catchAsync(c.trocar))
  .delete("/conteudos/:chave", equipe, validar(s.inicial), catchAsync(c.voltar))
  .post("/conteudos/:chave/previa", equipe, validar(s.previa), catchAsync(c.previa))
  .post("/conteudos/:chave/voltar", equipe, validar(s.voltar), catchAsync(c.voltar));
