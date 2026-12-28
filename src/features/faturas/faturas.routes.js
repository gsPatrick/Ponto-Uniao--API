import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { empresaAtiva, gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./faturas.controller.js";
import { faturaPdf, reciboPdf } from "./faturas-pdf.service.js";
import * as s from "./faturas.schema.js";

// Empresa bloqueada por dívida ou desativada continua entrando: é aqui que ela paga.
const dinheiro = [autenticar("gestor"), contaAtiva, gestor, permite("dinheiro")];
const paga = [...dinheiro, idempotencia];
const grava = [autenticar("gestor"), contaAtiva, gestor, empresaAtiva, permite("dinheiro"), idempotencia];

export default Router()
  .get("/faturas", dinheiro, validar(s.listar), catchAsync(c.listar))
  .get("/faturas.csv", dinheiro, validar(s.csv), catchAsync(c.csv))
  .get("/gastos", dinheiro, validar(s.gastos), catchAsync(c.gastos))
  .get("/gastos.pdf", dinheiro, validar(s.gastosCsv), catchAsync(c.gastosPdf))
  .get("/gastos.csv", dinheiro, validar(s.gastosCsv), catchAsync(c.gastosCsv))
  // Antes de /faturas/:id, que leria ".pdf" como parte do número.
  .get("/faturas/:id.pdf", dinheiro, validar(s.porId), catchAsync(c.pdf(faturaPdf)))
  .get("/faturas/:id/recibo.pdf", dinheiro, validar(s.porId), catchAsync(c.pdf(reciboPdf)))
  .get("/faturas/:id", dinheiro, validar(s.porId), catchAsync(c.ver))
  .get("/faturas/:id/papel", dinheiro, validar(s.porId), catchAsync(c.papel(false)))
  .get("/faturas/:id/recibo", dinheiro, validar(s.porId), catchAsync(c.papel(true)))
  .post("/faturas/:id/cobranca", paga, validar(s.cobrar), catchAsync(c.cobrar))
  .get("/cobrancas/:id", dinheiro, validar(s.porId), catchAsync(c.cobranca))
  .put("/cobrancas/:id/informada", paga, validar(s.porId), catchAsync(c.informado(true)))
  .delete("/cobrancas/:id/informada", paga, validar(s.porId), catchAsync(c.informado(false)))
  .get("/contestacoes", dinheiro, validar(s.contestacoes), catchAsync(c.contestacoes))
  .post("/contestacoes", grava, validar(s.contestar), catchAsync(c.contestar))
  .delete("/contestacoes/:id", grava, validar(s.porId), catchAsync(c.retirar));
