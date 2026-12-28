import { filtroUnidade } from "../../middlewares/perfil.js";
import { enviarPdf } from "../../utils/papel-pdf.js";
import { enviarPlanilha } from "../../utils/planilha.js";
import { cobrarFatura, informar, verCobranca } from "../pagamentos/cobrar.service.js";
import * as c from "./faturas-contestar.service.js";
import { acharFatura, listar as listarFaturas, telasDe } from "./faturas-lista.service.js";
import * as p from "./faturas-papel.service.js";
import { gastosPdf as montarGastos } from "./faturas-pdf.service.js";
import { gastosDaEmpresa } from "./gastos.service.js";
import { gastoPorMes, mesAtual } from "./mes-atual.service.js";

export async function listar(req, res) {
  const [lista, { atual, gasto }] = await Promise.all([listarFaturas(req.gestor, req.valido.query), mesAtual(req.gestor)]);
  res.json({ ...lista, atual, gastoMes: gasto, gastoPorMes: await gastoPorMes(req.gestor, gasto.done) });
}
export const ver = async (req, res) => res.json((await telasDe([await acharFatura(req.gestor, req.valido.params.id)]))[0]);
export const papel = (recibo) => async (req, res) => res.json(await p.papel(req.gestor, req.valido.params.id, recibo));
export const pdf = (fazer) => async (req, res) => { const { nome, conteudo } = await fazer(req.gestor, req.valido.params.id); enviarPdf(res, nome, conteudo); };
export const csv = async (req, res) => enviarPlanilha(res, "ponto-uniao-faturas.csv", await p.faturasCsv(req.gestor, req.valido.query));
export const gastos = async (req, res) => res.json(await gastosDaEmpresa(req.gestor, req.valido.query));
export async function gastosCsv(req, res) {
  const { unidadeId } = filtroUnidade(req.gestor, req.valido.query.unidade);
  enviarPlanilha(res, "ponto-uniao-gastos.csv", await p.gastosCsv(req.gestor, { mes: req.valido.query.mes, unidade: unidadeId }));
}
export async function gastosPdf(req, res) {
  const { mes, unidade } = req.valido.query, { nome, conteudo } = await montarGastos(req.gestor, filtroUnidade(req.gestor, unidade), mes);
  enviarPdf(res, nome, conteudo);
}
export const cobrar = async (req, res) => res.status(201).json(await cobrarFatura(req.gestor, req.valido.params.id, req.valido.body.metodo));
export const cobranca = async (req, res) => res.json(await verCobranca(req.gestor, req.valido.params.id));
export const informado = (sim) => async (req, res) => res.json(await informar(req.gestor, req.valido.params.id, sim));
export const contestacoes = async (req, res) => res.json(await c.contestacoes(req.gestor, req.valido.query));
export const contestar = async (req, res) => res.status(201).json(await c.contestar(req.gestor, req.conta.id, req.valido.body));
export const retirar = async (req, res) => { await c.retirar(req.gestor, req.valido.params.id); res.status(204).end(); };
