/** Em /v1/equipe. Sem Idempotency-Key: o corpo leva a senha, e repetir não muda nada. */
import { Router } from "express";
import { z } from "zod";
import { soDono } from "../../middlewares/dono.js";
import { validar } from "../../middlewares/validar.js";
import { id, senhaAtual } from "../../utils/campos.js";
import { catchAsync } from "../../utils/catch-async.js";
import { listar, mudarDono } from "./equipe-donos.service.js";

const mudar = { params: z.object({ id }), body: z.strictObject({ dono: z.boolean("Diga se a pessoa é dona."), senha: senhaAtual }) };
export default Router()
  .get("/donos", soDono, catchAsync(async (req, res) => res.json(await listar())))
  .put("/donos/:id", soDono, validar(mudar), catchAsync(async (req, res) => res.json(await mudarDono(req.conta, req.valido.params.id, req.valido.body, req.ip))));
