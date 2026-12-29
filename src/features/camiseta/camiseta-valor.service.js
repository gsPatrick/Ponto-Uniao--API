/** Quanto custa a camiseta, em quanto tempo chega e para onde vai o Pix. Tudo é regra do painel. */
import { regrasDe } from "../../config/regras-versoes.js";
import { RegraVersao, carregarRegras } from "../../models/RegraVersao.js";
import { conflito } from "../../utils/app-error.js";
import { paraCentavos } from "../../utils/horas.js";
import { daqui } from "../../utils/relogio.js";
import { regrasAgora, regrasParaMostrar } from "../regras/regras-ler.service.js";

const TOLERA_H = 24; // quem pagou com a tela aberta antes da troca ainda envia o comprovante daquele valor
/** A camiseta de graça não cobra nem a entrega. */
export function custo(v, modo) {
  const valorCentavos = paraCentavos(v.CAMISETA_VALOR);
  return { valorCentavos, entregaCentavos: valorCentavos && modo === "entrega" ? paraCentavos(v.CAMISETA_ENTREGA) : 0 };
}
const soma = (c) => c.valorCentavos + c.entregaCentavos;
/** `total`: o que a pessoa viu e pagou, em reais. Sem ele, vale o de agora. */
export async function custoDoPedido(modo, total, transaction) {
  const { versao, valores } = await regrasAgora(transaction), agora = { ...custo(valores, modo), regraVersao: versao };
  if (total === undefined || paraCentavos(total) === soma(agora)) return agora;
  const versoes = await RegraVersao.findAll({ attributes: ["versao", "em"], order: [["versao", "DESC"]], limit: 50, transaction });
  for (let i = 1; i < versoes.length && versoes[i - 1].em > daqui({ minutos: -TOLERA_H * 60 }); i++) {
    const { versao: antiga } = versoes[i]; await carregarRegras([antiga], transaction);
    const c = custo(regrasDe(antiga), modo);
    if (soma(c) === paraCentavos(total)) return { ...c, regraVersao: antiga };
  }
  throw conflito("valor-mudou", "O valor da camiseta mudou. Atualize a página e confira.");
}
/** O prazo que valia no pedido, em dias: [de, até]. */
export const prazoDe = (c) => { if (!c.regraVersao || c.modo === "foto") return null; const v = regrasDe(c.regraVersao); return [v.CAMISETA_PRAZO_DE, v.CAMISETA_PRAZO_ATE]; };
/** Para onde mandar o Pix. Nulo: sem dados no painel, a pessoa combina com o suporte. */
export async function pixDaCamiseta() {
  const { RECEBER: r } = (await regrasParaMostrar()).valores;
  return ["chave", "titular", "banco", "instrucao"].some((k) => r?.[k]) ? r : null;
}
