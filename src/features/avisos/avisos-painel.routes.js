import { Router } from "express";
import { z } from "zod";
import { AVISOS } from "../../config/conteudo/avisos.js";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as s from "./avisos-painel.service.js";

const equipe = [autenticar("equipe"), contaAtiva];
/** O tamanho e os {dados} são conferidos em conteudos-conferir.service.js, como ao salvar. */
const previa = { params: z.object({ modelo: z.enum(Object.keys(AVISOS), "Este aviso não existe.") }), body: z.strictObject({ textos: z.record(z.string(), z.unknown()).optional() }) };

/** Em /v1/equipe. Salvar os textos e os canais é em PUT /conteudos/avisos. */
export default Router()
  .get("/avisos", equipe, catchAsync(async (req, res) => res.json(await s.listar())))
  .post("/avisos/:modelo/previa", equipe, validar(previa), catchAsync(async (req, res) => res.json(await s.previa(req.valido.params.modelo, req.valido.body))));
