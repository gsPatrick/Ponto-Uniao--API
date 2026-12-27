import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo, gestor } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { proibido } from "../../utils/app-error.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./avisos.controller.js";
import * as s from "./avisos.schema.js";

const DA_AREA = { autonomo, gestor };
/** As duas áreas usam os mesmos endereços; a equipe tem o dela, em equipeAvisos. */
const perfil = (req, res, next) => (DA_AREA[req.conta.tipo] ? DA_AREA[req.conta.tipo](req, res, next) : next(proibido()));
const pessoa = [autenticar(), contaAtiva, perfil];

/** O que a equipe já viu no sino do painel. */
export const equipeAvisos = Router().post("/avisos/lidos", autenticar("equipe"), contaAtiva, idempotencia, validar(s.lidos), catchAsync(c.lidosDaEquipe));
export default Router()
  .get("/", pessoa, validar(s.listar), catchAsync(c.listar))
  .get("/novos", pessoa, catchAsync(c.contar))
  .post("/lidos", pessoa, idempotencia, validar(s.lidos), catchAsync(c.lidos))
  .get("/chave", c.chave)
  .post("/aparelhos", pessoa, idempotencia, validar(s.aparelho), catchAsync(c.inscrever))
  .delete("/aparelhos", autenticar(), validar(s.semAparelho), catchAsync(c.remover))
  .post("/teste", pessoa, validar(s.teste), catchAsync(c.testar));
