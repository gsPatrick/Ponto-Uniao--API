import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { limite } from "../../middlewares/limite.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./pagamentos.controller.js";
import * as s from "./pagamentos.schema.js";

export default Router()
  // Pública: quem fala é o banco. A assinatura é a única prova.
  .post("/aviso", limite("aviso-banco", 1200, 60), validar(s.aviso), catchAsync(c.aviso))
  .post("/simular/cobrancas/:id", autenticar("equipe"), contaAtiva, validar(s.simular), catchAsync(c.simular));
