/** Comprovante de que a empresa pagou a fatura. */
import { assinado, brl, data } from "./_escrever.js";

export default function comprovante({ fatura: f, empresa: e, papel }) {
  return {
    ...assinado(papel), selo: { texto: "Pagamento recebido", tom: "certo" }, destaque: ["Valor pago", brl(f.total)],
    campos: [["Pago por", e.razao || e.nome], ["CNPJ", e.cnpj], ["Pago em", data(f.paidOn)], ["Forma", f.method], ["Fatura", f.name], ["Vencimento", data(f.vencimento)], ["Unidade", f.unidade && e.unidades.find((u) => u.id === f.unidade)?.nome], ["Nota fiscal", f.notaFiscal], ["Código da fatura", f.id]],
  };
}
