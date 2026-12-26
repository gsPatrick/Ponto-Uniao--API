import { Router } from "express";
import { autenticar, contaAtiva } from "../../middlewares/autenticar.js";
import { idempotencia } from "../../middlewares/idempotencia.js";
import { limite } from "../../middlewares/limite.js";
import { daEmpresaToda, empresaAtiva, gestor, permite } from "../../middlewares/perfil.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import { listarDaEmpresa } from "../avaliacoes/avaliacoes.schema.js";
import * as c from "./empresa-conta.controller.js";
import * as s from "./empresa-conta.schema.js";

const loja = [autenticar("gestor"), contaAtiva, gestor, empresaAtiva];
const conta = [...loja, permite("conta"), idempotencia];
const pessoas = [...loja, permite("pessoas"), idempotencia];
/** Sair é direito de qualquer papel, até com a empresa desativada. Tirar outra pessoa é do Responsável. */
const sairOuTirar = (req, res, next) => (req.params.id === req.gestor.id ? next() : empresaAtiva(req, res, (e) => (e ? next(e) : permite("pessoas")(req, res, next))));
const convite = limite("convidar", 60, 3600, "Muitos convites seguidos. Espere um pouco.");

export default Router()
  // Empresa desativada ainda lê a própria situação e o motivo.
  .get("/", autenticar("gestor"), contaAtiva, gestor, catchAsync(c.ver))
  .patch("/", conta, validar(s.dados), catchAsync(c.salvar))
  .patch("/cobranca", loja, permite("dinheiro"), daEmpresaToda, idempotencia, validar(s.cobranca), catchAsync(c.salvarCobranca))
  .post("/unidades", conta, validar(s.criarUnidade), catchAsync(c.criarUnidade))
  .patch("/unidades/:id", conta, validar(s.editarUnidade), catchAsync(c.editarUnidade))
  .delete("/unidades/:id", conta, validar(s.porId), catchAsync(c.removerUnidade))
  .post("/gestores", pessoas, convite, validar(s.convidar), catchAsync(c.convidar))
  .patch("/gestores/:id", pessoas, validar(s.editarGestor), catchAsync(c.editarGestor))
  // Sem chave de repetição: ela guardaria um resumo do corpo, e a senha está nele. Repetir responde 404.
  .delete("/gestores/:id", autenticar("gestor"), contaAtiva, gestor, sairOuTirar, validar(s.removerGestor), catchAsync(c.removerGestor))
  .get("/gestores/:id/convite", ...loja, permite("pessoas"), validar(s.porId), catchAsync(c.verConvite))
  .post("/gestores/:id/convite", pessoas, convite, validar(s.porId), catchAsync(c.reenviar))
  .get("/avaliacoes", loja, validar(listarDaEmpresa), catchAsync(c.avaliacoes))
  .get("/gastos.csv", loja, permite("dinheiro"), validar(s.gastos), catchAsync(c.gastos));
