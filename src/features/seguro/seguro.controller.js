import { retirar as retirarPedido } from "../suporte/pedidos.service.js";
import { quem } from "../suporte/quem.service.js";
import * as imagem from "./seguro-imagem.service.js";
import * as seguro from "./seguro.service.js";

export const ver = async (req, res) => res.json(await seguro.ver(quem(req)));
export const registrar = async (req, res) => res.status(201).json(await seguro.registrar(quem(req), req.valido.body));
export const retirar = async (req, res) => { await retirarPedido(quem(req), req.valido.params.id, "seguro"); res.status(204).end(); };

const mostrar = (res, { mime, conteudo }) => res.set({ "Content-Type": mime, "Content-Disposition": "inline", "Cache-Control": "private, max-age=3600", "Content-Security-Policy": "sandbox; default-src 'none'" }).send(conteudo);
export const abrirImagem = async (req, res) => mostrar(res, await imagem.abrir(req.valido.params.id));
export const prepararImagem = async (req, res) => res.status(201).json(await imagem.preparar(req.conta));
export const abrirImagemDaEquipe = async (req, res) => mostrar(res, await imagem.abrir(req.valido.params.id, { daEquipe: true }));
