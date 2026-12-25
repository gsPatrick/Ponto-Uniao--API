import { Router } from "express";
import { limite } from "../../middlewares/limite.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./consultas.controller.js";
import * as s from "./consultas.schema.js";

const poucas = limite("consulta-publica", 30, 60, "Muitas consultas. Espere um minuto.");
export const cepRoutes = Router().get("/:cep", poucas, validar(s.porCep), catchAsync(c.cep));
export const cnpjRoutes = Router().get("/:cnpj", poucas, validar(s.porCnpj), catchAsync(c.cnpj));
