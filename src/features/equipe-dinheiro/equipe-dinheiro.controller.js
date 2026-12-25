import * as c from "./equipe-contestacoes.service.js";
import * as p from "./equipe-pagamentos.service.js";
import * as r from "./equipe-retidos.service.js";

const lista = (fn) => async (req, res) => res.json(await fn(req.valido.query));
const acao = (fn) => async (req, res) => res.json(await fn(req.conta, req.valido.params.id, req.valido.body, req.ip));

export const repasses = lista(p.repasses);
export const reenviar = async (req, res) => res.json(await p.reenviar(req.conta, req.valido.params.id, req.ip));
export const faturas = lista(p.faturas);
export const notaFiscal = acao((conta, id, corpo, ip) => p.notaFiscal(conta, id, corpo.numero, ip));
export const bloqueio = acao(p.bloqueio);
export const problemas = lista(p.problemas);
export const ganhos = lista(async (q) => { await p.existeConta(q.conta); return r.ganhosDe(q); });
export const retidos = lista(r.listarRetidos);
export const reter = async (req, res) => res.status(201).json(await r.reter(req.conta, req.valido.params.id, req.valido.body.motivo, req.ip));
export const liberar = async (req, res) => res.json(await r.resolver(req.conta, req.valido.params.id, {}, req.ip));
export const descontar = acao(r.resolver);
export const contestacoes = lista(c.listar);
export const decidir = acao(c.decidir);
