/** Suspeitas, chave Pix e vínculo com a empresa: o que a equipe faz na conta de uma pessoa. */
import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./equipe-pessoas.controller.js";
import * as s from "./equipe-pessoas.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];

export default Router()
  .get("/alertas", equipe, validar(s.listarAlertas), catchAsync(c.listarAlertas))
  .post("/alertas/:id/decisao", equipe, idempotencia, validar(s.decidirAlerta), catchAsync(c.decidirAlerta))
  .get("/pessoas/:id/suspeita", equipe, validar(s.porPessoa), catchAsync(c.verEfeito))
  .get("/vinculos", equipe, validar(s.listarVinculos), catchAsync(c.listarVinculos))
  .put("/gestores/:id/vinculo", equipe, idempotencia, validar(s.mudarVinculo), catchAsync(c.mudarVinculo))
  .get("/registros-de-acesso", equipe, validar(s.listarExcluidas), catchAsync(c.listarExcluidas))
  .post("/registros-de-acesso", equipe, validar(s.verRegistros), catchAsync(c.verRegistros))
  .put("/pessoas/:id/chave-pix", equipe, idempotencia, validar(s.trocarChave), catchAsync(c.trocarChave));
