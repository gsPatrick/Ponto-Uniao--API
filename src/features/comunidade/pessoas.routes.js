import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { modulo } from "../../middlewares/modulo.js";
import { autonomo } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./pessoas.controller.js";
import * as s from "./pessoas.schema.js";

/** Só quem trabalha. Sem `contaAtiva`: o que a conta desativada pode é uma escolha da equipe, conferida no serviço. */
const pessoa = [autenticar("autonomo"), autonomo], ligada = modulo("COMUNIDADE_LIGADA"), escreve = [...pessoa, idempotencia, ligada];
/** Sair, apagar, tirar o ponto, bloquear e denunciar valem mesmo com a Comunidade desligada. */
const protege = [...pessoa, idempotencia];
const equipe = [autenticar("equipe"), contaAtiva];

export default Router()
  .get("/eu", pessoa, catchAsync(c.minha))
  .put("/eu", escreve, validar(s.perfil), catchAsync(c.salvarPerfil))
  .delete("/eu", protege, catchAsync(c.sair))
  .get("/resumo", pessoa, catchAsync(c.resumo))
  .post("/visita", protege, catchAsync(c.visitar))
  .get("/publicacoes", pessoa, validar(s.listar), catchAsync(c.publicacoes))
  .post("/publicacoes", escreve, validar(s.publicar), catchAsync(c.publicar))
  .post("/fotos", escreve, catchAsync(c.prepararFoto))
  .get("/publicacoes/:id", pessoa, validar(s.porId), catchAsync(c.publicacao))
  .get("/publicacoes/:id/foto", pessoa, validar(s.porId), catchAsync(c.fotoDaPublicacao))
  .get("/publicacoes/:id/comentarios", pessoa, validar(s.comentarios), catchAsync(c.comentarios))
  .post("/publicacoes/:id/comentarios", escreve, validar(s.comentar), catchAsync(c.comentar))
  .put("/itens/:id/ponto", escreve, validar(s.porId), catchAsync(c.darPonto))
  .delete("/itens/:id/ponto", protege, validar(s.porId), catchAsync(c.tirarPonto))
  .delete("/itens/:id", protege, validar(s.porId), catchAsync(c.apagar))
  .get("/perfis/:id", pessoa, validar(s.porId), catchAsync(c.perfil))
  .get("/perfis/:id/foto", pessoa, validar(s.porId), catchAsync(c.fotoDoPerfil))
  .put("/perfis/:id/bloqueio", protege, validar(s.porId), catchAsync(c.bloquear))
  .delete("/perfis/:id/bloqueio", protege, validar(s.porId), catchAsync(c.desbloquear))
  .post("/denuncias", protege, validar(s.denunciar), catchAsync(c.denunciar))
  .post("/contestacoes", protege, validar(s.contestar), catchAsync(c.contestar));

export const equipeComunidade = Router()
  .get("/comunidade/fila", equipe, validar(s.fila), catchAsync(c.fila))
  .get("/comunidade/itens/:id/foto", equipe, validar(s.porId), catchAsync(c.fotoDoItem))
  .post("/comunidade/itens/:id/decisao", equipe, idempotencia, validar(s.decidirItem), catchAsync(c.decidirItem))
  .post("/comunidade/perfis/:id/decisao", equipe, idempotencia, validar(s.decidirPerfil), catchAsync(c.decidirPerfil));
