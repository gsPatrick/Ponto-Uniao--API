/** Informe do ano de quem trabalha: quanto recebeu em cada mês. */
import { assinado, brl, contar, data } from "./_escrever.js";

export default function informe({ nome, cpf, ano, emitido, meses, total, papel }) {
  return {
    ...assinado(papel), destaque: [`Recebido em ${ano}`, brl(total)],
    campos: [["Nome", nome], ["CPF", cpf], ["Ano", String(ano)], ["Emitido em", data(emitido)]],
    blocos: [{ titulo: "Mês a mês", vazio: "Nenhum Pix recebido neste ano.", linhas: meses.map((m) => ({ texto: m.name, apoio: contar(m.n, "Pix recebido", "Pix recebidos"), valor: brl(m.valor) })) }],
    total: ["Total do ano", brl(total)], aviso: "Soma só o que o banco já confirmou, pelo dia em que cada Pix caiu.",
  };
}
