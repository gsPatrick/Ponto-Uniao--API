import * as s from "./conteudos.service.js";

export const campos = async (req, res) => res.json(await s.camposDoConteudo());
export const listar = async (req, res) => res.json(await s.listarConteudos());
export const historico = async (req, res) => res.json(await s.historicoDeConteudos(req.valido.query));
export const ver = async (req, res) => res.json(await s.ver(req.valido.params.chave, req.valido.query.versao));
export const previa = async (req, res) => res.json(await s.previa(req.valido.params.chave, req.valido.body));
const acao = (fn) => async (req, res) => res.json(await fn(req.conta, req.valido.params.chave, req.valido.body, req.ip));
export const trocar = acao(s.trocar);
export const voltar = acao(s.voltar);
