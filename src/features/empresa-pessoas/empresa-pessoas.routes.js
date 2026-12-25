import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { empresaAtiva, gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { baixar } from "../empresa-missoes/empresa-missoes.controller.js";
import { baixar as filtros } from "../empresa-missoes/empresa-missoes.schema.js";
import * as c from "./empresa-pessoas.controller.js";
import * as s from "./empresa-pessoas.schema.js";

const empresa = [autenticar("gestor"), contaAtiva, gestor, empresaAtiva];
const favorita = [...empresa, permite("publicar"), idempotencia, validar(s.porId)];
const bloqueia = [...empresa, permite("pessoas"), idempotencia, validar(s.porId)];

export default Router()
  // A planilha de missões fica aqui porque "/missoes.csv" não casa com o prefixo "/missoes".
  .get("/missoes.csv", empresa, validar(filtros), catchAsync(baixar))
  .get("/pessoas", empresa, validar(s.listar), catchAsync(c.listar))
  .get("/pessoas/:id", empresa, validar(s.porId), catchAsync(c.ver))
  .put("/favoritos/:id", favorita, catchAsync(c.favorito(true)))
  .delete("/favoritos/:id", favorita, catchAsync(c.favorito(false)))
  .put("/bloqueados/:id", bloqueia, catchAsync(c.bloqueado(true)))
  .delete("/bloqueados/:id", bloqueia, catchAsync(c.bloqueado(false)));
