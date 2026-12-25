import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./eventos.controller.js";
import * as s from "./eventos.schema.js";

/** EventSource não manda cabeçalho: com as duas áreas abertas, a área vem no endereço. */
const areaNoEndereco = (req, res, next) => { if (req.valido.query.area) req.headers["x-area"] = req.valido.query.area; next(); };

export default Router().get("/", validar(s.abrir), areaNoEndereco, autenticar(), contaAtiva, catchAsync(c.abrir));
