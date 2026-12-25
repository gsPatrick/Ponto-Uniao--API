import { Router } from "express";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./conteudo.controller.js";

export default Router().get("/", catchAsync(c.ver));
