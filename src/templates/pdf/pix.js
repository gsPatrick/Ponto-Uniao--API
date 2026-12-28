/** Comprovante de um Pix enviado a quem trabalha. Nunca fala da taxa que a empresa paga. */
import { assinado, brl, data, diaMes, horas, juntar } from "./_escrever.js";

export const tipoDoPix = (p) => (p.credito ? "Crédito de contestação" : p.early ? "Pix antecipado" : "Repasse da semana");
export default function pix({ nome, pix: p, papel }) {
  const soma = Math.round((p.total + p.fee) * 100) / 100;
  return {
    ...assinado(papel), selo: { texto: "Pix enviado", tom: "certo" }, destaque: ["Valor recebido", brl(p.total)],
    campos: [["Para", nome], ["Pago em", data(p.paidOn ?? p.date)], ["Tipo", tipoDoPix(p)], ["Chave Pix", p.chave], ...(p.fimAFim ? [["Código no banco", p.fimAFim]] : [["Código do pedido", p.idBanco]])],
    blocos: [{ titulo: "O que foi pago", linhas: p.items.map((i) => ({ data: diaMes(i.date), texto: i.roleName, apoio: juntar(i.place, i.hours > 0 && horas(i.hours), i.note), valor: brl(i.pay) })) }],
    somas: p.fee > 0 ? [["Soma", brl(soma)], [p.early ? "Taxa para antecipar" : "Taxa do Pix", `- ${brl(p.fee)}`]] : [], total: ["Você recebeu", brl(p.total)],
  };
}
