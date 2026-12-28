/** As listas do dinheiro em planilha, com os mesmos filtros e a mesma conta da tela. Cada uma fica na auditoria: arquivo baixado sai do nosso controle. */
import { Auditoria } from "../../models/index.js";
import { paraCentavos } from "../../utils/horas.js";
import { planilha, Valor } from "../../utils/planilha.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { listarRecargas } from "../saldo/recarga-conferir.service.js";
import { linhasDeSaldo } from "../saldo/saldo-geral.service.js";
import { ganho } from "./equipe-caixa.service.js";
import { faturas } from "./equipe-pagamentos.service.js";

export const LINHAS_MAX = 5000;
const TUDO = { limite: LINHAS_MAX, cursor: 0 };
const valor = (emReais) => new Valor(paraCentavos(emReais)), dia = (quando) => (quando ? diaEm(quando) : "");
/** `total` maior que `linhas`: a planilha parou no limite. */
const registrar = (equipe, acao, filtros, linhas, total, ip) => Auditoria.create({ contaId: equipe.id, acao: `${acao}.planilha`, alvo: acao, detalhe: { ...Object.fromEntries(Object.entries(filtros).filter(([, v]) => v)), linhas, total }, ip, em: agora() });

const FASE = { aguardando: "Esperando pagamento", conferencia: "Para conferir", confirmada: "Confirmada", diferente: "Confirmada com outro valor", recusada: "Recusada", vencida: "Vencida", cancelada: "Cancelada pela empresa" };
export async function recargasCsv(equipe, q, ip) {
  const { itens, total } = await listarRecargas({ ...q, ...TUDO });
  await registrar(equipe, "recarga", q, itens.length, total, ip);
  return planilha(["Empresa", "CNPJ", "Unidade", "Valor pedido", "Valor recebido", "Situação", "Pedida em", "Pedida por", "Avisou que pagou em", "Conferida em", "Código do Pix", "Motivo", "Como entrou", "Comprovante"],
    itens.map((r) => [r.empresa.nome, r.empresa.cnpj, r.unidade.nome, valor(r.valor), r.recebido === null ? "" : valor(r.recebido), FASE[r.fase], dia(r.criadaEm), r.por, dia(r.informadaEm), dia(r.conferidaEm ?? r.pagaEm), r.codigoPix, r.motivo, r.modo === "automatico" ? "Automática, pela Efí" : "Manual", r.comprovante ? "Sim" : "Não"]));
}
export async function saldosCsv(equipe, q, ip) {
  const { linhas, soma } = await linhasDeSaldo({ ...q, ...TUDO });
  await registrar(equipe, "saldo", q, linhas.length, soma.total, ip);
  return planilha(["Empresa", "CNPJ", "Unidade", "Saldo", "Devendo", "Reservado em missões"], linhas.map((l) => [l.empresa, l.cnpj, l.nome, new Valor(l.saldo), new Valor(l.devendo), new Valor(l.reservado)]));
}
const ESTADO = { vencida: "Vencida", aberta: "Em aberto", paga: "Paga" };
export async function faturasCsv(equipe, q, ip) {
  const { itens, total } = await faturas({ ...q, ...TUDO });
  await registrar(equipe, "fatura", q, itens.length, total, ip);
  return planilha(["Empresa", "Mês", "Valor", "Vencimento", "Situação", "Paga em", "Nota fiscal"], itens.map((f) => [f.empresa.nome, f.competencia, valor(f.total), f.vencimento, ESTADO[f.state], dia(f.pagaEm), f.notaFiscal]));
}
/** As duas últimas linhas fecham a conta: o que veio das antecipações e o total do período, iguais aos de /dinheiro/ganho. */
export async function ganhoCsv(equipe, q, ip) {
  const g = await ganho({ ...q, ...TUDO }), { itens, total } = g.empresas;
  await registrar(equipe, "ganho", q, itens.length, total, ip);
  return planilha(["De onde veio", "Missões", "Valor das pessoas", "Ganho"], [
    ...itens.map((e) => [e.nome, e.missoes, valor(e.base), valor(e.taxa)]), ["Antecipações", "", "", valor(g.antecipacoes.taxa)], ["Total do período", g.missoes.quantas, valor(g.missoes.base), valor(g.total)],
  ]);
}
