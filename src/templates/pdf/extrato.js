/** Extrato de quem trabalha: os Pix, mês a mês. O que ainda não saiu vem à parte e fica fora do total. */
import { assinado, brl, contar, data, diaMes } from "./_escrever.js";
import { tipoDoPix } from "./pix.js";

const linha = (p) => ({ data: diaMes(p.paidOn ?? p.date), texto: tipoDoPix(p), apoio: `${contar(p.n, "missão", "missões")}${p.fee > 0 ? `, taxa de ${brl(p.fee)}` : ""}`, valor: brl(p.total) });
/** meses: [{ name, total, pix: [...] }], do mais novo ao mais antigo. */
export default function extrato({ nome, filtro, emitido, meses, aCaminho, total, papel }) {
  const n = meses.reduce((t, m) => t + m.pix.length, 0), falta = aCaminho.reduce((t, p) => t + p.total, 0);
  return {
    ...assinado(papel), destaque: ["Total recebido", brl(total)],
    campos: [["Nome", nome], ["Emitido em", data(emitido)], ["Pix recebidos", contar(n, "Pix", "Pix")], ["Período", filtro || (meses.length > 1 ? `${meses.at(-1).name} a ${meses[0].name.toLowerCase()}` : meses[0]?.name)]],
    blocos: [
      ...(aCaminho.length ? [{ titulo: "A caminho", valor: brl(falta), texto: "Ainda não saiu. Por isso não entra no total.", linhas: aCaminho.map(linha) }] : []),
      ...meses.map((m) => ({ titulo: m.name, valor: brl(m.total), linhas: m.pix.map(linha) })),
      ...(meses.length || aCaminho.length ? [] : [{ titulo: "Seus Pix", vazio: "Nenhum Pix neste período." }]),
    ],
    total: ["Total recebido", brl(total)],
  };
}
