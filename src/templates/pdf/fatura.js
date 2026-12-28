/** Fatura do mês, para a empresa. Mostra a taxa: nunca vai para quem trabalha. */
import { assinado, brl, contar, data, diaMes, horas, juntar } from "./_escrever.js";

export default function fatura({ fatura: f, empresa: e, papel }) {
  const nomes = new Map(e.unidades.map((u) => [u.id, u.nome])), taxa = f.taxa ?? 0;
  const [texto, tom] = f.state === "paga" ? [`Paga em ${data(f.paidOn)}`, "certo"] : f.state === "vencida" ? ["Vencida", "alerta"] : ["Em aberto", "espera"];
  return {
    ...assinado(papel), selo: { texto, tom }, destaque: ["Total da fatura", brl(f.total)],
    campos: [["Empresa", e.razao || e.nome], ["CNPJ", e.cnpj], ["Fechada em", data(f.fechadaEm)], ["Vencimento", data(f.vencimento)], ["Unidade", f.unidade && nomes.get(f.unidade)], ["Número do pedido", e.pedido], ["Nota fiscal", f.notaFiscal]],
    blocos: [{ titulo: "Missões do mês", vazio: "Nenhuma missão neste mês.", linhas: f.items.map((i) => ({ data: diaMes(i.date), texto: i.text || i.roleName, apoio: juntar(i.text && i.roleName, nomes.get(i.unit), i.people > 0 && contar(i.people, "pessoa", "pessoas"), i.hours > 0 && horas(i.hours)), valor: brl(i.pay) })) }],
    somas: taxa ? [["Missões", brl(f.total - taxa)], [papel.nomeDaTaxa, brl(taxa)]] : [], total: ["Total", brl(f.total)],
  };
}
