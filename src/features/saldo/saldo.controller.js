import { paraCentavos } from "../../utils/horas.js";
import { enviarPlanilha } from "../../utils/planilha.js";
import { cobrarRecarga } from "../pagamentos/cobrar.service.js";
import * as e from "./estornos.service.js";
import * as r from "./recarga-empresa.service.js";
import * as s from "./saldo-lista.service.js";

export const ver = async (req, res) => res.json(await s.verSaldo(req.gestor, req.valido.query));
export const csv = async (req, res) => enviarPlanilha(res, "ponto-uniao-saldo.csv", await s.saldoCsv(req.gestor, req.valido.query));
export const estornos = async (req, res) => res.json(await e.estornos(req.gestor, req.valido.query));
export const estornosCsv = async (req, res) => enviarPlanilha(res, "ponto-uniao-estornos.csv", await e.estornosCsv(req.gestor, req.valido.query));
export async function recarregar(req, res) {
  const { unit, value, method } = req.valido.body;
  res.status(201).json(await cobrarRecarga(req.gestor, { unit, centavos: paraCentavos(value), metodo: method }));
}
const daRecarga = (fn) => async (req, res) => res.json(await fn(req.gestor, req.valido.params.id));
export const recarga = daRecarga(r.verRecarga);
export const informarRecarga = daRecarga((g, id) => r.informarRecarga(g, id, true));
export const naoPaguei = daRecarga((g, id) => r.informarRecarga(g, id, false));
export const cancelarRecarga = daRecarga(r.cancelarRecarga);
export const mandarComprovante = async (req, res) => res.status(201).json(await r.mandarComprovante(req.gestor, req.valido.params.id));
export async function comprovante(req, res) {
  const { mime, conteudo } = await r.abrirMeuComprovante(req.gestor, req.valido.params.id);
  res.set("Cache-Control", "private, no-store").type(mime).send(conteudo);
}
