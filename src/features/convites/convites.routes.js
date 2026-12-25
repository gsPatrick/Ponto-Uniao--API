import { Router } from "express";
import { limite } from "../../middlewares/limite.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./convites.controller.js";
import * as s from "./convites.schema.js";

export default Router()
  .use(limite("convite", 30, 900))
  .get("/:token", validar(s.porToken), catchAsync(c.ver))
  .post("/:token/aceitar", validar(s.aceitar), catchAsync(c.aceitar));
