import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { feitoEm } from "../../middlewares/feito-em.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { modulo } from "../../middlewares/modulo.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./ganhos.controller.js";
import * as s from "./ganhos.schema.js";

// Ler vale também para a conta desativada: ela ainda tem dinheiro a receber. Mudar algo, não.
const eu = [autenticar("autonomo"), autonomo];
const ativo = [autenticar("autonomo"), contaAtiva, autonomo];
const grava = [...ativo, idempotencia];

export default Router()
  .get("/ganhos", eu, catchAsync(c.ver))
  .get("/ganhos/extrato", eu, validar(s.extrato), catchAsync(c.extrato))
  .get("/ganhos/extrato.csv", eu, validar(s.extratoCsv), catchAsync(c.extratoCsv))
  .get("/ganhos/extrato.pdf", eu, validar(s.extratoPdf), catchAsync(c.extratoPdf))
  .get("/ganhos/informe.pdf", eu, validar(s.informe), catchAsync(c.informePdf))
  .get("/ganhos/pix/:id.pdf", eu, validar(s.porId), catchAsync(c.pixPdf))
  .get("/ganhos/analise", eu, validar(s.analise), catchAsync(c.analise))
  .get("/ganhos/informe", eu, validar(s.informe), catchAsync(c.informe))
  .get("/ganhos/pix/:id", eu, validar(s.porId), catchAsync(c.umPix))
  .get("/antecipacoes/previa", ativo, modulo("ANTECIPACAO_LIGADA"), validar(s.previa), catchAsync(c.previa))
  .post("/antecipacoes", grava, modulo("ANTECIPACAO_LIGADA"), validar(s.antecipar), catchAsync(c.antecipar))
  .get("/contestacoes", eu, validar(s.contestacoes), catchAsync(c.contestacoes))
  .post("/contestacoes", grava, validar(s.contestar), catchAsync(c.contestar))
  .delete("/contestacoes/:id", grava, validar(s.porId), catchAsync(c.retirar))
  .post("/retidos/:id/contestar", grava, feitoEm, validar(s.contestarRetido), catchAsync(c.contestarRetido))
  .get("/gastos", eu, validar(s.gastos), catchAsync(c.gastos))
  .post("/gastos", grava, validar(s.anotar), catchAsync(c.anotar))
  .patch("/gastos/:id", grava, validar(s.mudarGasto), catchAsync(c.mudarGasto))
  .delete("/gastos/:id", grava, validar(s.porId), catchAsync(c.apagarGasto))
  .get("/pix", eu, c.verChave)
  // Sem Idempotency-Key: o corpo leva a senha, e o resumo dele ficaria guardado. Repetir a mesma chave não muda nada.
  .put("/pix", ativo, validar(s.chave), catchAsync(c.trocarChave));
