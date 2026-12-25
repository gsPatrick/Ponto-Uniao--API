import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { modulo } from "../../middlewares/modulo.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { naoExiste } from "../../utils/app-error.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./vida.controller.js";
import * as s from "./vida.schema.js";

// Montado em /v1: a proteção fica em cada rota, senão bloquearia as outras features.
const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];

const rotas = Router();
// Desligada, a rota não existe para ninguém. O que a pessoa guardou continua no banco.
const ligada = modulo("VIDA_LIGADA", () => naoExiste("Não encontramos esta página."));
rotas
  .get("/vida/hoje", pessoa, ligada, catchAsync(c.hoje))
  .patch("/autonomo/vida", pessoa, ligada, idempotencia, validar(s.salvar), catchAsync(c.salvar));
export default rotas;
