import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { limite } from "../../middlewares/limite.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./pagamentos.controller.js";
import * as s from "./pagamentos.schema.js";

const doGateway = [limite("aviso-gateway", 1200, 60), validar(s.avisoDoGateway), catchAsync(c.avisoDoGateway)];
export default Router()
  // Pública: quem fala é o banco. A assinatura é a única prova.
  .post("/aviso", limite("aviso-banco", 1200, 60), validar(s.aviso), catchAsync(c.aviso))
  // O da Efí. Ela põe "/pix" no fim do endereço que cadastramos.
  .post("/aviso/:credencial/:segredo", ...doGateway)
  .post("/aviso/:credencial/:segredo/pix", ...doGateway)
  .post("/simular/cobrancas/:id", autenticar("equipe"), contaAtiva, validar(s.simular), catchAsync(c.simular));
