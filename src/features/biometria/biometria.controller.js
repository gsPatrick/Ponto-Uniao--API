import { responder } from "../acesso/acesso.controller.js";
import * as usar from "./biometria-usar.service.js";
import * as biometria from "./biometria.service.js";

const cliente = (req) => ({ ip: req.ip, userAgent: req.get("user-agent") });
export const listar = async (req, res) => res.json({ itens: await biometria.listar(req.conta) });
export const pedirNova = async (req, res) => res.json(await biometria.pedirNova(req.conta, req.sessao, req.valido.body));
export const guardarNova = async (req, res) => res.status(201).json(await biometria.guardarNova(req.conta, req.valido.body, cliente(req)));
export const remover = async (req, res) => { await biometria.remover(req.conta, req.sessao, req.valido.params.id, req.valido.body.senha, req.ip); res.status(204).end(); };
export const pedirConfirmacao = async (req, res) => res.json(await usar.pedirConfirmacao(req.conta));
export const confirmar = async (req, res) => res.json(await usar.confirmar(req.conta, req.valido.body));
export const pedirEntrada = async (req, res) => res.json(await usar.pedirEntrada());
export const entrar = async (req, res) => responder(res, await usar.entrarComChave(req.valido.body, cliente(req)));
