import * as regras from "./regras.service.js";
import { regrasDaEquipe, regrasDoPublico } from "./regras-ver.service.js";

const PUBLICO = { autonomo: "autonomo", gestor: "empresa" };
export const ver = async (req, res) => res.json(await regrasDaEquipe());
export const publicar = async (req, res) => res.status(201).json(await regras.publicarRegras(req.conta, req.valido.body, req.ip));
export const previa = async (req, res) => res.json(await regras.previaDeRegras(req.valido.body));
export const historico = async (req, res) => res.json(await regras.historicoDeRegras(req.valido.query));
export const versao = async (req, res) => res.json(await regras.verVersao(req.valido.params.versao));
export const minhas = async (req, res) => res.json(await regrasDoPublico(PUBLICO[req.conta.tipo] ?? "empresa", req.valido?.params?.versao));
