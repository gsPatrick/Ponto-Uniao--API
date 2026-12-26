import { APARELHO, PEDIDO, porAparelho, porPedido, porSessao, tirarPedido, tirarSessao } from "../../utils/cookies.js";
import * as acesso from "./acesso.service.js";
import { cnpjLivre, cpfLivre, empresaNaReceita } from "./consulta.service.js";
import { anotarEquipe } from "./registro-equipe.service.js";
import { registrar } from "./registrar.service.js";
import { encerrarSessao } from "./sessao.service.js";

const cliente = (req) => ({ ip: req.ip, userAgent: req.get("user-agent"), aparelho: req.cookies[APARELHO] });
export function responder(res, { token, tipoConta, pedido, aparelho, resposta }) {
  if (pedido) porPedido(res, pedido);
  if (token) { tirarPedido(res); porSessao(res, tipoConta, token); if (aparelho) porAparelho(res, aparelho); }
  res.json(resposta);
}
export const consultarCpf = async (req, res) => { await cpfLivre(req.valido.body.cpf); res.json({ livre: true }); };
export const consultarCnpj = async (req, res) => { const { cnpj } = req.valido.body; await cnpjLivre(cnpj); res.json(await empresaNaReceita(cnpj)); };
export const cadastrar = async (req, res) => { const { pedido, ...resposta } = await registrar(req.valido.body, cliente(req)); res.status(201); responder(res, { pedido, resposta }); };
export const pedirCodigo = async (req, res) => res.json(await acesso.pedirCodigo(req.valido.body, req.cookies[PEDIDO]));
export const conferirCodigo = async (req, res) => responder(res, await acesso.conferirCodigo(req.valido.body, req.cookies[PEDIDO], cliente(req)));
export const entrar = async (req, res) => responder(res, await acesso.entrar(req.valido.body, cliente(req)));
export const trocarSenha = async (req, res) => { await acesso.trocarSenha(req.valido.body, req.ip); res.status(204).end(); };
export const sair = async (req, res) => { await encerrarSessao(req.sessao); await anotarEquipe(req.conta, "sair", req.ip); tirarSessao(res, req.conta.tipo); res.status(204).end(); };
export const eu = async (req, res) => res.json(await acesso.resumoDaConta(req.conta));
