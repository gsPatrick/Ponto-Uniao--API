import * as aparelhos from "./avisos-aparelhos.service.js";
import * as lista from "./avisos-lista.service.js";

export const listar = async (req, res) => res.json(await lista.listar(req.conta, req.gestor, req.valido.query));
export const contar = async (req, res) => res.json({ novos: await lista.contarNovos(req.conta, req.gestor) });
export const lidosDaEquipe = async (req, res) => { await lista.marcarLidosDaEquipe(req.conta, req.valido.body.ids); res.status(204).end(); };
export const lidos = async (req, res) => res.json(await lista.marcarLidos(req.conta, req.gestor, req.valido.body.ids));
export const chave = (req, res) => res.json(aparelhos.chave());
export const inscrever = async (req, res) => res.status(201).json(await aparelhos.inscrever(req.conta, req.sessao, req.valido.body));
export const remover = async (req, res) => { await aparelhos.remover(req.conta, req.sessao, req.valido.body.endpoint); res.status(204).end(); };
export const testar = async (req, res) => res.json(await aparelhos.testar(req.conta, req.sessao, req.valido.body));
