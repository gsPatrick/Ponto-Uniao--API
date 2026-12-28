/** Gastos do mês, para a empresa: uma linha por pessoa. Mostra a taxa: nunca vai para quem trabalha. */
import { assinado, brl, contar, data, diaMes, horas, juntar } from "./_escrever.js";

export default function gastos({ empresa: e, mes, unidade, emitido, unidades, linhas, soma, papel }) {
  const porUnidade = unidades.length > 1;
  return {
    ...assinado(papel), destaque: [`Total de ${mes.toLowerCase()}`, brl(soma.total)],
    campos: [["Empresa", e.razao || e.nome], ["CNPJ", e.cnpj], ["Mês", mes], ["Unidade", unidade], ["Trabalhos feitos", contar(linhas.length, "trabalho", "trabalhos")], ["Emitido em", data(emitido)]],
    blocos: linhas.length ? unidades.map((u) => ({ titulo: porUnidade ? u.nome : "Quem trabalhou", valor: porUnidade ? brl(u.valor) : "", linhas: linhas.filter((l) => l.unidadeId === u.id).map((l) => ({ data: diaMes(l.dia), texto: l.nome, apoio: juntar(l.funcao, horas(l.horas), !l.ok && "horas a conferir"), valor: brl(l.valor) })) })) : [{ titulo: "Quem trabalhou", vazio: "Ninguém trabalhou neste mês." }],
    somas: [["Pessoas", brl(soma.pay)], [papel.nomeDaTaxa, brl(soma.fee)]], total: ["Total", brl(soma.total)],
    aviso: linhas.some((l) => !l.ok) ? "As horas a conferir ainda podem mudar o total." : "",
  };
}
