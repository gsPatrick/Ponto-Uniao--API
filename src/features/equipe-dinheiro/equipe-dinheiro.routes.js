import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { soDono } from "../../middlewares/dono.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./equipe-dinheiro.controller.js";
import * as s from "./equipe-dinheiro.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];
const grava = [...equipe, idempotencia];

export default Router()
  .get("/dinheiro/caixa", equipe, catchAsync(c.verCaixa))
  .get("/dinheiro/ganho", equipe, validar(s.ganho), catchAsync(c.verGanho))
  .get("/dinheiro/ganho.csv", equipe, validar(s.ganhoCsv), catchAsync(c.ganhoCsv))
  .get("/dinheiro/saldos", equipe, validar(s.saldos), catchAsync(c.saldos))
  .get("/dinheiro/saldos.csv", equipe, validar(s.saldosCsv), catchAsync(c.saldosCsv))
  .get("/dinheiro/saldos-baixos", equipe, validar(s.saldosBaixos), catchAsync(c.saldosBaixos))
  .get("/dinheiro/recargas", equipe, validar(s.recargas), catchAsync(c.recargas))
  .get("/dinheiro/recargas.csv", equipe, validar(s.recargasCsv), catchAsync(c.recargasCsv))
  .get("/dinheiro/recargas/:id/comprovante", equipe, validar(s.porId), catchAsync(c.comprovanteDaRecarga))
  .post("/dinheiro/recargas/:id/confirmar", grava, validar(s.confirmarRecarga), catchAsync(c.confirmarRecarga))
  .post("/dinheiro/recargas/:id/recusar", grava, validar(s.recusarRecarga), catchAsync(c.recusarRecarga))
  .get("/dinheiro/empresas/:id/movimentos", equipe, validar(s.movimentos), catchAsync(c.movimentos))
  // Sem `idempotencia`: o service guarda a chave no livro do saldo. Assim o 409 sem-fundo pode ser repetido com mesmoAssim.
  .post("/dinheiro/unidades/:unidade/saldo", equipe, validar(s.adicionarSaldo), catchAsync(c.adicionarSaldo))
  .post("/dinheiro/movimentos/:id/corrigir", equipe, validar(s.corrigirSaldo), catchAsync(c.corrigirSaldo))
  .get("/dinheiro/repasses", equipe, validar(s.repasses), catchAsync(c.repasses))
  .get("/dinheiro/repasses.csv", equipe, validar(s.repassesCsv), catchAsync(c.repassesCsv))
  .get("/dinheiro/repasses/semana", equipe, catchAsync(c.semana))
  .post("/dinheiro/repasses/feitos", grava, validar(s.feitos), catchAsync(c.feitos))
  .get("/dinheiro/repasses/:id", equipe, validar(s.porId), catchAsync(c.verRepasse))
  // Sem Idempotency-Key: a resposta guardada teria a chave Pix inteira.
  .post("/dinheiro/repasses/:id/chave", equipe, validar(s.porId), catchAsync(c.mostrarChave))
  .post("/dinheiro/repasses/:id/feito", grava, validar(s.feito), catchAsync(c.feito))
  .post("/dinheiro/repasses/:id/devolvido", grava, validar(s.devolvido), catchAsync(c.devolvido))
  .post("/dinheiro/repasses/:id/soltar", grava, validar(s.feito), catchAsync(c.soltar))
  // Sem Idempotency-Key: o corpo leva a senha. Repetir não muda nada.
  .post("/dinheiro/repasses/:id/assumir", soDono, validar(s.assumir), catchAsync(c.assumir))
  .post("/dinheiro/repasses/:id/reenviar", grava, validar(s.porId), catchAsync(c.reenviar))
  .get("/dinheiro/faturas", equipe, validar(s.faturas), catchAsync(c.faturas))
  .get("/dinheiro/faturas.csv", equipe, validar(s.faturasCsv), catchAsync(c.faturasCsv))
  .post("/dinheiro/faturas/:id/confirmar", grava, validar(s.confirmarFatura), catchAsync(c.confirmarFatura))
  .post("/dinheiro/faturas/:id/recusar", grava, validar(s.recusarRecarga), catchAsync(c.recusarFatura))
  .put("/dinheiro/faturas/:id/nota-fiscal", grava, validar(s.notaFiscal), catchAsync(c.notaFiscal))
  .post("/dinheiro/empresas/:id/bloqueio", grava, validar(s.bloqueio), catchAsync(c.bloqueio))
  .get("/dinheiro/problemas", equipe, validar(s.problemas), catchAsync(c.problemas))
  .post("/dinheiro/problemas/:id/resolvido", equipe, validar(s.problemaResolvido), catchAsync(c.problemaResolvido))
  .get("/dinheiro/ganhos", equipe, validar(s.ganhos), catchAsync(c.ganhos))
  .post("/dinheiro/ganhos/:id/reter", grava, validar(s.reter), catchAsync(c.reter))
  .get("/dinheiro/retidos", equipe, validar(s.retidos), catchAsync(c.retidos))
  .post("/dinheiro/retidos/:id/liberar", grava, validar(s.porId), catchAsync(c.liberar))
  .post("/dinheiro/retidos/:id/descontar", grava, validar(s.descontar), catchAsync(c.descontar))
  .get("/dinheiro/contestacoes", equipe, validar(s.contestacoes), catchAsync(c.contestacoes))
  .post("/dinheiro/contestacoes/:id/decisao", grava, validar(s.decidir), catchAsync(c.decidir));
