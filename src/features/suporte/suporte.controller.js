import * as pedidos from "./pedidos.service.js";
import { abrirAnexo as abrirAnexoMeu, prepararAnexo as preparar, tirarAnexo as tirar } from "./anexos.service.js";
import { disposicao } from "../../utils/nome-arquivo.js";
import { quem } from "./quem.service.js";
import * as suporte from "./suporte.service.js";

export const listar = async (req, res) => res.json(await suporte.listar(quem(req), req.valido.query));
export const criar = async (req, res) => res.status(201).json(await suporte.criar(quem(req), req.valido.body));
export const responder = async (req, res) => res.status(201).json(await pedidos.responder(quem(req), req.valido.params.id, req.valido.body));
export const mudar = async (req, res) => res.json(await pedidos.mudarSituacao(quem(req), req.valido.params.id, req.valido.body.situacao));
export const apagar = async (req, res) => { await pedidos.apagar(quem(req), req.valido.params.id); res.status(204).end(); };
/** PDF vai como download e nada roda: nem script do PDF, nem página disfarçada. O tipo é o que a API conferiu, e o navegador não adivinha outro. */
export const entregar = (res, { mime, nome, conteudo }) => res.set({
  "Content-Type": mime, "X-Content-Type-Options": "nosniff", "Content-Disposition": disposicao(mime === "application/pdf" ? "attachment" : "inline", nome),
  "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox; default-src 'none'",
}).send(conteudo);
export const prepararAnexo = async (req, res) => res.status(201).json(await preparar(req.conta, req.valido.body));
export const tirarAnexo = async (req, res) => { await tirar(req.conta, req.valido.params.id); res.status(204).end(); };
export const abrirAnexo = async (req, res) => entregar(res, await abrirAnexoMeu(req.conta, await pedidos.alcance(quem(req)), req.valido.params.id, !!req.valido.query.mini));
