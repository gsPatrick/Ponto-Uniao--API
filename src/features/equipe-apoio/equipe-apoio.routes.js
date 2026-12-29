import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as imagem from "../seguro/seguro.controller.js";
import * as cursos from "../cursos/cursos.controller.js";
import * as dosCursos from "../cursos/cursos.schema.js";
import * as c from "./equipe-apoio.controller.js";
import * as s from "./equipe-apoio.schema.js";

const equipe = [autenticar("equipe"), contaAtiva];
const grava = [...equipe, idempotencia];

export default Router()
  .get("/armazenamento", equipe, catchAsync(c.armazenamento))
  .post("/armazenamento/teste", equipe, catchAsync(c.testarArquivos))
  .get("/pedidos", equipe, validar(s.pedidos), catchAsync(c.listarPedidos))
  .get("/pedidos/:id", equipe, validar(s.porId), catchAsync(c.abrirPedido))
  .patch("/pedidos/:id", grava, validar(s.mudarPedido), catchAsync(c.mudarPedido))
  .post("/pedidos/:id/mensagens", grava, validar(s.responder), catchAsync(c.responderPedido))
  .post("/anexos", equipe, validar(s.prepararAnexo), catchAsync(c.prepararAnexo))
  .get("/anexos/:id", equipe, validar(s.abrirAnexo), catchAsync(c.abrirAnexo))
  .delete("/anexos/:id", equipe, validar(s.porId), catchAsync(c.tirarAnexo))
  .post("/seguro/imagem", equipe, catchAsync(imagem.prepararImagem))
  .get("/seguro/imagem/:id", equipe, validar(s.porId), catchAsync(imagem.abrirImagemDaEquipe))
  .post("/cursos/arquivos", equipe, catchAsync(cursos.prepararArquivo))
  .get("/cursos/arquivos/:id", equipe, validar(dosCursos.porArquivo), catchAsync(cursos.abrirArquivoDaEquipe))
  .post("/cursos/videos", equipe, validar(dosCursos.video), catchAsync(cursos.prepararVideo))
  .put("/cursos/videos/:id/partes/:n", equipe, validar(dosCursos.parte), cursos.lerParte, catchAsync(cursos.receberParte))
  .post("/cursos/videos/:id/concluir", equipe, validar(dosCursos.porArquivo), catchAsync(cursos.concluirVideo))
  .get("/documentos", equipe, validar(s.documentos), catchAsync(c.listarDocumentos))
  .get("/documentos/para-todos", equipe, validar(s.pagina), catchAsync(c.listarParaTodos))
  .post("/documentos/para-todos/previa", equipe, validar(s.previaParaTodos), catchAsync(c.previaParaTodos))
  .post("/documentos/para-todos", grava, validar(s.pedirParaTodos), catchAsync(c.pedirParaTodos))
  .post("/documentos/:id/decisao", grava, validar(s.decidirDocumento), catchAsync(c.decidirDocumento))
  .get("/carteiras", equipe, validar(s.carteiras), catchAsync(c.listarCarteiras))
  .post("/carteiras/:id/decisao", grava, validar(s.decidirCarteira), catchAsync(c.decidirCarteira))
  .post("/contas/:id/documentos", grava, validar(s.pedirDocumento), catchAsync(c.pedirDocumento))
  .get("/camisetas", equipe, validar(s.camisetas), catchAsync(c.listarCamisetas))
  .post("/camisetas/etapa", grava, validar(s.mudarCamisetas), catchAsync(c.mudarCamisetas))
  .patch("/camisetas/:id", grava, validar(s.mudarCamiseta), catchAsync(c.mudarCamiseta))
  .post("/contas/autonomo/:id/curso", grava, validar(s.marcarCurso), catchAsync(c.marcarCurso))
  .post("/contas/autonomo/:id/camiseta", grava, validar(s.marcarRecebida), catchAsync(c.marcarRecebida))
  .get("/dicas", equipe, validar(s.dicas), catchAsync(c.listarDicas))
  .post("/dicas/:id/decisao", grava, validar(s.decidirDica), catchAsync(c.decidirDica))
  .get("/contas", equipe, validar(s.contas), catchAsync(c.listarContas))
  .get("/contas/:area/:id", equipe, validar(s.verConta), catchAsync(c.verConta))
  // Sem Idempotency-Key: a resposta leva CPF e chave, e não pode ficar guardada. Cada pedido fica na auditoria.
  .post("/contas/:area/:id/dados", equipe, validar(s.verConta), catchAsync(c.verDados))
  .post("/contas/:area/:id/situacao", grava, validar(s.mudarConta), catchAsync(c.mudarConta))
  .post("/revisoes/:id/decisao", grava, validar(s.decidirRevisao), catchAsync(c.decidirRevisao))
  .get("/avaliacoes", equipe, validar(s.avaliacoes), catchAsync(c.listarAvaliacoes))
  .post("/avaliacoes/:id/decisao", grava, validar(s.decidir), catchAsync(c.decidirNota));
