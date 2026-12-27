import { enviarPlanilha } from "../../utils/planilha.js";
import { assumir as assumirPix, soltarChave } from "../pagamentos/saida-equipe.service.js";
import { confirmarFatura as faturaChegou, recusarFatura as faturaNaoChegou } from "../pagamentos/fatura-manual.service.js";
import { marcarPixDevolvido, marcarPixFeito } from "../pagamentos/pix-manual.service.js";
import { listarSaldosBaixos } from "../saldo/saldo-baixo.service.js";
import { listarSaldos } from "../saldo/saldo-geral.service.js";
import * as recarga from "../saldo/recarga-conferir.service.js";
import { adicionarSaldo as adicionar, corrigirSaldo as corrigir } from "../saldo/saldo-equipe.service.js";
import { caixa, ganho } from "./equipe-caixa.service.js";
import * as c from "./equipe-contestacoes.service.js";
import { movimentosDaEmpresa } from "./equipe-movimentos.service.js";
import * as p from "./equipe-pagamentos.service.js";
import * as csv from "./equipe-planilhas.service.js";
import * as x from "./equipe-repasses.service.js";
import * as r from "./equipe-retidos.service.js";
import { comPrazo } from "../equipe-painel/prazo-da-fila.service.js";

const lista = (fn, filas, podeEstar) => async (req, res) => { const l = await fn(req.valido.query); res.json(filas ? await comPrazo(filas, l, podeEstar) : l); };
const acao = (fn) => async (req, res) => res.json(await fn(req.conta, req.valido.params.id, req.valido.body, req.ip));

export const verCaixa = async (req, res) => res.json(await caixa());
export const verGanho = lista(ganho);
export const saldos = lista(listarSaldos);
const baixar = (nome, fn) => async (req, res) => enviarPlanilha(res, `ponto-uniao-${nome}.csv`, await fn(req.conta, req.valido.query, req.ip));
export const [recargasCsv, saldosCsv, faturasCsv, ganhoCsv] = [baixar("recargas", csv.recargasCsv), baixar("saldos", csv.saldosCsv), baixar("faturas", csv.faturasCsv), baixar("ganho", csv.ganhoCsv)];
export const saldosBaixos = lista(listarSaldosBaixos);
export const movimentos = async (req, res) => res.json(await movimentosDaEmpresa(req.valido.params.id, req.valido.query));
export const repasses = lista(x.listar, ["pixComFalha"], (i) => i.situacao === "falhou");
export const semana = async (req, res) => res.json(await x.semana());
export const verRepasse = async (req, res) => res.json(await x.ver(req.valido.params.id));
export const mostrarChave = async (req, res) => res.set("Cache-Control", "no-store").json(await x.mostrarChave(req.conta, req.valido.params.id, req.ip));
export const repassesCsv = async (req, res) => enviarPlanilha(res, "ponto-uniao-repasses.csv", await x.csv(req.conta, req.valido.query, req.ip));
export const feito = async (req, res) => res.json(await marcarPixFeito(req.conta, req.valido.params.id, req.ip, req.valido.body.conferido));
export async function feitos(req, res) {
  const { ids, conferidos } = req.valido.body, vistos = new Map(conferidos.map((c) => [c.id, c.conferido]));
  res.json(await x.emLote(ids, (id) => marcarPixFeito(req.conta, id, req.ip, vistos.get(id))));
}
export const soltar = async (req, res) => res.json(await soltarChave(req.conta, req.valido.params.id, req.valido.body.conferido, req.ip));
export const assumir = acao(assumirPix);
export const devolvido = acao((conta, id, corpo, ip) => marcarPixDevolvido(conta, id, corpo.motivo, ip, corpo.valor));
export const reenviar = async (req, res) => res.json(await p.reenviar(req.conta, req.valido.params.id, req.ip));
export const faturas = lista(p.faturas);
export const confirmarFatura = acao(faturaChegou);
export const recusarFatura = acao(faturaNaoChegou);
export const notaFiscal = acao((conta, id, corpo, ip) => p.notaFiscal(conta, id, corpo.numero, ip));
export const bloqueio = acao(p.bloqueio);
export const problemas = lista(p.problemas);
export const problemaResolvido = async (req, res) => res.json(await p.resolverProblema(req.conta, req.valido.params.id, req.ip));
export const ganhos = lista(async (q) => { await p.existeConta(q.conta); return r.ganhosDe(q); });
export const retidos = lista(r.listarRetidos, ["retidos"]);
export const reter = async (req, res) => res.status(201).json(await r.reter(req.conta, req.valido.params.id, req.valido.body.motivo, req.ip));
export const liberar = async (req, res) => res.json(await r.resolver(req.conta, req.valido.params.id, {}, req.ip));
export const descontar = acao(r.resolver);
export const contestacoes = lista(c.listar, ["contestacoes"]);
export const decidir = acao(c.decidir);
export const recargas = lista(recarga.listarRecargas, ["recargas"]);
export const confirmarRecarga = acao(recarga.confirmarRecarga);
export const recusarRecarga = acao(recarga.recusarRecarga);
export async function comprovanteDaRecarga(req, res) {
  const { mime, conteudo } = await recarga.abrirComprovante(req.conta, req.valido.params.id, req.ip);
  res.set({ "Content-Type": mime, "Content-Disposition": "inline", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox; default-src 'none'" }).send(conteudo);
}
const repeticao = (req) => req.get("idempotency-key");
export const adicionarSaldo = async (req, res) => res.status(201).json(await adicionar(req.conta, { unidadeId: req.valido.params.unidade, ...req.valido.body }, repeticao(req), req.ip));
export const corrigirSaldo = async (req, res) => res.status(201).json(await corrigir(req.conta, req.valido.params.id, req.valido.body, repeticao(req), req.ip));
