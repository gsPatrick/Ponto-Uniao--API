import { Router } from "express";
import { autenticar } from "../../middlewares/autenticar.js";
import { limite } from "../../middlewares/limite.js";
import { validar } from "../../middlewares/validar.js";
import { catchAsync } from "../../utils/catch-async.js";
import * as c from "./acesso.controller.js";
import * as s from "./acesso.schema.js";

const MIN = 60;
// A resposta revela quem já é cliente: poucas consultas por endereço.
const consulta = limite("consulta", 10, MIN, "Muitas tentativas. Espere um minuto.");
const tentativa = limite("acesso", 30, 15 * MIN);

export default Router()
  .post("/cpf", consulta, validar(s.consultaCpf), catchAsync(c.consultarCpf))
  .post("/cnpj", consulta, validar(s.consultaCnpj), catchAsync(c.consultarCnpj))
  .post("/cadastro", tentativa, validar(s.cadastro), catchAsync(c.cadastrar))
  .post("/codigo", tentativa, validar(s.pedirCodigo), catchAsync(c.pedirCodigo))
  .post("/codigo/conferir", tentativa, validar(s.conferirCodigo), catchAsync(c.conferirCodigo))
  .post("/entrar", tentativa, validar(s.entrar), catchAsync(c.entrar))
  .post("/senha", tentativa, validar(s.trocarSenha), catchAsync(c.trocarSenha))
  .post("/sair", autenticar(), catchAsync(c.sair))
  .get("/eu", autenticar(), catchAsync(c.eu));
