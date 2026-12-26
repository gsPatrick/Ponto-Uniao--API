import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { feitoEm } from "../../middlewares/feito-em.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { empresaAtiva, gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./empresa-missoes.controller.js";
import * as s from "./empresa-missoes.schema.js";

// Ver a equipe e os valores é de todo papel; cada ação pede a permissão dela.
const empresa = [autenticar("gestor"), contaAtiva, gestor, empresaAtiva];
const publica = [...empresa, permite("publicar")];
const muda = [...empresa, permite("missoes"), idempotencia];
const horas = [...empresa, permite("horas"), idempotencia, feitoEm];
const PESSOA = "/:id/pessoas/:pessoa";

export default Router()
  .get("/", empresa, validar(s.listar), catchAsync(c.listar))
  .post("/", publica, idempotencia, validar(s.publicar), catchAsync(c.publicar))
  .post("/previa", publica, validar(s.previa), catchAsync(c.previa))
  .get("/dias", empresa, validar(s.diasComMissao), catchAsync(c.dias))
  .get("/:id", empresa, validar(s.porId), catchAsync(c.ver))
  .patch("/:id", muda, validar(s.editar), catchAsync(c.editar))
  .delete("/:id", muda, validar(s.cancelar), catchAsync(c.cancelar))
  .get("/:id/codigo", empresa, permite("horas"), validar(s.porId), catchAsync(c.codigo))
  .post("/:id/horas/confirmar", horas, validar(s.confirmarVarias), catchAsync(c.confirmarVarias))
  .post(`${PESSOA}/horas/confirmar`, horas, validar(s.porPessoa), catchAsync(c.confirmar))
  .post(`${PESSOA}/horas/informar`, horas, validar(s.informar), catchAsync(c.informar))
  .post(`${PESSOA}/horas/propor`, horas, validar(s.propor), catchAsync(c.propor))
  .post(`${PESSOA}/horarios/aceitar`, horas, validar(s.porPessoa), catchAsync(c.aceitar))
  .post(`${PESSOA}/falta`, horas, validar(s.porPessoa), catchAsync(c.faltou))
  .delete(`${PESSOA}/falta`, horas, validar(s.porPessoa), catchAsync(c.naoFaltou))
  .post(`${PESSOA}/entrada`, horas, validar(s.porPessoa), catchAsync(c.entrada))
  .post(`${PESSOA}/saida`, horas, validar(s.porPessoa), catchAsync(c.saida))
  .post(`${PESSOA}/extra`, horas, validar(s.extra), catchAsync(c.extra))
  .post(`${PESSOA}/negada/resposta`, horas, validar(s.responder), catchAsync(c.negada))
  .post(`${PESSOA}/avaliacao`, empresa, permite("avaliar"), idempotencia, feitoEm, validar(s.avaliar), catchAsync(c.avaliar));
