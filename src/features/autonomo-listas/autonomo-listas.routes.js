import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./autonomo-listas.controller.js";
import * as s from "./autonomo-listas.schema.js";

// Outras features dividem /v1/autonomo: a proteção vai em cada rota, nunca no router inteiro.
const pessoa = [autenticar("autonomo"), contaAtiva, autonomo];
const grava = [...pessoa, idempotencia];

export default Router()
  .get("/salvas", pessoa, validar(s.listar), catchAsync(c.listar("salva")))
  .put("/salvas/:id", grava, validar(s.porId), catchAsync(c.marcar("salva")))
  .delete("/salvas/:id", grava, validar(s.porId), catchAsync(c.desmarcar("salva")))
  .get("/avise-me", pessoa, validar(s.listar), catchAsync(c.listar("avise")))
  .put("/avise-me/:id", grava, validar(s.porId), catchAsync(c.marcar("avise")))
  .delete("/avise-me/:id", grava, validar(s.porId), catchAsync(c.desmarcar("avise")))
  .get("/lojas-escondidas", pessoa, catchAsync(c.verLojas))
  .put("/lojas-escondidas/:empresa", grava, validar(s.porEmpresa), catchAsync(c.esconder))
  .delete("/lojas-escondidas/:empresa", grava, validar(s.porEmpresa), catchAsync(c.mostrar));
