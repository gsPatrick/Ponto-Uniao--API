/** A fatura e o comprovante para baixar. Mesmo conteúdo de `billPaper` e `receiptPaper`, do front. */
import { funcao } from "../../config/funcoes.js";
import { diaMes } from "../../utils/calendario.js";
import { papelPdf } from "../../utils/papel-pdf.js";
import { papel } from "./faturas-papel.service.js";

const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (dia) => dia.split("-").reverse().join("/");
const horas = (h) => `${h.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${h === 1 ? "hora" : "horas"}`;
const AVISO = "Este documento não é nota fiscal.";

export async function faturaPdf(gestor, id) {
  const { fatura: f, empresa: e } = await papel(gestor, id, false);
  const nomes = new Map(e.unidades.map((u) => [u.id, u.nome]));
  const conteudo = await papelPdf({
    titulo: `Fatura de ${f.name.toLowerCase()}`, aviso: AVISO,
    campos: [["Empresa", e.razao || e.nome], ["CNPJ", e.cnpj], ["Vencimento", data(f.vencimento)], ["Situação", f.state === "paga" ? `Paga em ${data(f.paidOn)}` : f.state === "vencida" ? "Vencida" : "Em aberto"],
      ...(f.unidade ? [["Unidade", nomes.get(f.unidade)]] : []), ...(e.pedido ? [["Número do pedido", e.pedido]] : []), ...(f.notaFiscal ? [["Nota fiscal", f.notaFiscal]] : [])],
    linhas: [...f.items.map((i) => [`${diaMes(i.date)}, ${funcao(i.role)?.nome ?? i.role}, ${i.text || horas(i.hours)}, ${nomes.get(i.unit) ?? ""}`, brl(i.pay)]), ...(f.taxa ? [["Taxa do Ponto União", brl(f.taxa)]] : [])],
    total: ["Total", brl(f.total)],
  });
  return { nome: `fatura-${f.key}.pdf`, conteudo };
}
export async function reciboPdf(gestor, id) {
  const { fatura: f, empresa: e } = await papel(gestor, id, true);
  const conteudo = await papelPdf({
    titulo: "Comprovante de pagamento", aviso: AVISO,
    campos: [["Empresa", e.razao || e.nome], ["CNPJ", e.cnpj], ["Fatura", f.name], ["Pago em", data(f.paidOn)], ["Forma", f.method]],
    linhas: [], total: ["Valor pago", brl(f.total)],
  });
  return { nome: `comprovante-${f.key}.pdf`, conteudo };
}
