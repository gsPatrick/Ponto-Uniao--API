/** Como cada valor aparece nos PDFs. */
import { diaMes } from "../../utils/calendario.js";
export { diaMes };
export const brl = (v) => (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
export const data = (dia) => (dia ? dia.split("-").reverse().join("/") : "");
export const contar = (n, um, varios) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
/** 4 → "4 horas"; 12.5 → "12 h 30 min". */
export function horas(h) {
  const min = Math.round((h ?? 0) * 60), [inteiras, resto] = [Math.floor(min / 60), min % 60];
  return resto ? (inteiras ? `${inteiras.toLocaleString("pt-BR")} h ${resto} min` : `${resto} min`) : contar(inteiras, "hora", "horas");
}
export const juntar = (...partes) => partes.filter(Boolean).join(", ");
/** Quem assina: o bloco `papel`, que vem do painel. */
export const assinado = ({ titulo, observacao, rodape, contato, emissor }) => ({ titulo, observacao, rodape, contato, emissor });
