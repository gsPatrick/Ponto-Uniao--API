import { continuarSaida } from "../pagamentos/saida.service.js";
import { listarComissoes, pedirComissao as comissaoAgora } from "./comissao.service.js";
import { verConferencia } from "./conferencia.service.js";
import { gravarParecer } from "./pareceres.service.js";
import * as passagem from "./passagem.service.js";
import * as credenciais from "./credenciais.service.js";

const acao = (fn) => async (req, res) => res.json(await fn(req.conta, req.valido.params.id, req.valido.body, req.ip));
export const ver = async (req, res) => res.json(await credenciais.verGateway());
/** Um Pix só, agora. Se passar, a fila anda. */
export const tentarSaida = async (req, res) => { await continuarSaida({ ja: true }); res.json(await credenciais.verGateway()); };
export const gravar = async (req, res) => res.status(201).json(await credenciais.gravar(req.conta, req.valido.body, req.ip));
export const testar = async (req, res) => res.json(await credenciais.testar(req.conta, req.valido.params.id, req.valido.body, req.ip));
export const ativar = acao(credenciais.ativar);
export const desligar = acao(credenciais.desligar);
export const cadastrarAvisos = acao(credenciais.cadastrarAvisos);
export const conferencia = async (req, res) => res.json(await verConferencia());
export const verPassagem = async (req, res) => res.json(await passagem.verPassagem());
export const passar = async (req, res) => res.json(await passagem.passar(req.conta, req.valido.body, req.ip));
export const comissoes = async (req, res) => res.json({ itens: await listarComissoes() });
export const pedirComissao = async (req, res) => res.json(await comissaoAgora(req.conta, req.valido.body));
export const parecer = async (req, res) => res.json(await gravarParecer(req.conta, req.valido.body, req.ip));
export const mudarReserva = acao(credenciais.mudarReserva);
