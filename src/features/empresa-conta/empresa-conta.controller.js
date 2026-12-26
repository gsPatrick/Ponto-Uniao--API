import { filtroUnidade } from "../../middlewares/perfil.js";
import { listarAvaliacoes } from "../avaliacoes/avaliacoes-listar.service.js";
import { empresaBase } from "./empresa-base.service.js";
import * as dados from "./empresa-dados.service.js";
import { planilhaGastos } from "./empresa-gastos.service.js";
import * as gestores from "./empresa-gestores.service.js";
import * as unidades from "./empresa-unidades.service.js";

/**
 * O link do convite vale como uma senha. Ele vai na resposta, mas não na cópia que a repetição guarda no banco:
 * quem repetir a mesma chave recebe o gestor sem o link, e pode reenviar.
 */
const responderConvite = (res, status, { link, ...gestor }) => {
  if (!link) return res.status(status).json(gestor);
  const enviar = res.send.bind(res);
  res.send = () => { res.send = enviar; return enviar(JSON.stringify({ ...gestor, link })); };
  res.status(status).json(gestor);
};
export const ver = async (req, res) => res.json(await empresaBase(req.gestor));
export const salvar = async (req, res) => res.json(await dados.salvarDados(req, req.valido.body));
export const salvarCobranca = async (req, res) => res.json(await dados.salvarCobranca(req, req.valido.body));
export const criarUnidade = async (req, res) => res.status(201).json(await unidades.criarUnidade(req, req.valido.body));
export const editarUnidade = async (req, res) => res.json(await unidades.editarUnidade(req, req.valido.params.id, req.valido.body));
export const removerUnidade = async (req, res) => { await unidades.removerUnidade(req, req.valido.params.id); res.status(204).end(); };
export const convidar = async (req, res) => responderConvite(res, 201, await gestores.convidar(req, req.valido.body));
export const verConvite = async (req, res) => { const corpo = await gestores.verConvite(req.empresa.id, req.valido.params.id); res.set("Cache-Control", "private, no-store").json(corpo); };
export const reenviar = async (req, res) => responderConvite(res, 200, await gestores.reenviar(req, req.valido.params.id));
export const editarGestor = async (req, res) => responderConvite(res, 200, await gestores.editarGestor(req, req.valido.params.id, req.valido.body));
export const removerGestor = async (req, res) => { await gestores.removerGestor(req, req.valido.params.id, req.valido.body.senha); res.status(204).end(); };
export const avaliacoes = async (req, res) => { const { unidade, ...filtro } = req.valido.query; res.json(await listarAvaliacoes(filtroUnidade(req.gestor, unidade), filtro, { doDono: true })); };
export const gastos = async (req, res) => {
  const { unidade, mes } = req.valido.query;
  const planilha = await planilhaGastos(filtroUnidade(req.gestor, unidade), mes);
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="ponto-uniao-gastos.csv"' }).send(planilha);
};
