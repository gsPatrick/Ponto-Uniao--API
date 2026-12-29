/** Receber antes. A pessoa manda as missões; o valor é sempre o nosso. */
import { Auditoria, Repasse, sequelize } from "../../models/index.js";
import { AppError, conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { esconderChave } from "../../utils/pix.js";
import { agora } from "../../utils/relogio.js";
import { taxaDe } from "../../utils/taxa.js";
import { diaEm, momentoEm } from "../../utils/tempo.js";
import { DENTRO } from "../../utils/valor-sql.js";
import { diaEHora } from "../avisos/avisos-prontos.service.js";
import { suspensaoAtiva, travaAntecipar } from "../suspensao/suspensao.service.js";
import { cotar } from "../pagamentos/antecipacao-conta.service.js";
import { abrirPix, chaveDe, enviar, travarCarteira } from "../pagamentos/pix.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { comItens, consulta, emAberto, ganhoTela } from "./ganhos-lista.service.js";
import { proximoPix } from "./repasse-previsto.service.js";

/** Diz por que cada missão pedida não pode ser antecipada. Sem lista, vale tudo o que pode. */
async function escolher(contaId, missoes, transaction) {
  const livres = await emAberto(contaId, { livres: true }, transaction);
  if (!missoes) return livres;
  const pedidas = [...new Set(missoes)];
  const escolhidas = livres.filter((g) => pedidas.includes(g.missao));
  if (new Set(escolhidas.map((g) => g.missao)).size === pedidas.length) return escolhidas;
  const resto = pedidas.filter((id) => !livres.some((g) => g.missao === id));
  const casos = await consulta(`SELECT p.missao_id, g.id AS ganho, g.repasse_id AS pix FROM participacoes p LEFT JOIN ganhos g ON g.participacao_id = p.id WHERE p.conta_id = :contaId AND p.missao_id IN (:resto) AND ${DENTRO}`, { contaId, resto }, transaction);
  if (casos.length < resto.length) throw naoExiste("Não encontramos esta missão.");
  if (casos.some((c) => c.pix)) throw conflito("ja-paga", "Uma destas missões já foi paga. Atualize a tela.");
  if (casos.some((c) => !c.ganho)) throw naoPermitido("nao-confirmada", "A loja ainda não confirmou as horas de uma destas missões.");
  throw naoPermitido("retida", "Um destes valores está em análise e não pode ser antecipado.");
}
/**
 * Cada modo sai de uma conta, então vira um pedido. Quase sempre é um só. `cota` é a do total, e é ela que a tela mostra e a pessoa confirma.
 * A taxa de cada pedido é a parte dele nessa conta: somadas, dão a taxa de um pedido só, no centavo.
 */
function dividir(ganhos, regras, quando) {
  const cota = cotar(ganhos, regras, quando), pedidos = [];
  let [somado, cobrado] = [0, 0];
  for (const deste of Object.values(Object.groupBy(ganhos, (g) => g.modo))) {
    const total = deste.reduce((t, g) => t + g.centavos, 0);
    if (!total) continue; // só valores zerados: não há o que mandar por esta conta
    somado += total;
    const ate = taxaDe(somado, regras.TAXA_ANTECIPACAO_PCT), taxa = ate - cobrado;
    cobrado = ate;
    pedidos.push({ ganhos: deste, cota: { ...cota, total, taxa, liquido: total - taxa } });
  }
  return { cota, pedidos };
}
/** O que a pessoa vê antes de confirmar: o que escolheu, quanto custa, quanto cai e até quando. */
const cotaTela = (c) => ({ total: reais(c.total), pct: c.pct, fee: reais(c.taxa), net: reais(Math.max(0, c.liquido)), ate: momentoEm(c.previstoEm), until: momentoEm(c.previstoEm) });
export async function previa(autonomo, missoes) {
  const [ganhos, { valores }, { date: next }] = await Promise.all([escolher(autonomo.contaId, missoes), regrasAgora(), proximoPix(autonomo.contaId)]);
  const { cota, pedidos } = dividir(ganhos, valores, agora());
  return { items: ganhos.map(ganhoTela), ...cotaTela(cota), ...(pedidos.length > 1 && { pixes: pedidos.length }), pix: esconderChave(chaveDe(autonomo)), next };
}
/**
 * visto: { fee, ate }, o que estava na tela quando a pessoa confirmou. Se a taxa ou o prazo já é outro, nada acontece:
 * ela recebe os valores novos e confirma de novo.
 */
export async function antecipar(contaId, { missoes, visto }, ip) {
  const repasses = await sequelize.transaction(async (transaction) => {
    const autonomo = await travarCarteira(contaId, transaction);
    if (!autonomo.pixCifrado) throw naoPermitido("sem-chave", "Cadastre a sua chave Pix antes de antecipar.");
    const pausa = await suspensaoAtiva(contaId, transaction, { motivo: "falta" });
    if (travaAntecipar(pausa)) throw naoPermitido("suspensa", `Você está em suspensão por falta e não pode antecipar até ${diaEHora(pausa.fimEm)}. O Pix da semana sai normalmente.`, { fim: pausa.fimEm.toISOString() });
    const ganhos = await escolher(contaId, missoes, transaction);
    const { versao, valores } = await regrasAgora(transaction);
    const { cota, pedidos } = dividir(ganhos, valores, agora()), tela = cotaTela(cota);
    if (visto && (visto.fee !== tela.fee || visto.ate !== tela.ate)) throw conflito("regra-mudou", "A taxa ou o prazo mudou. Confira os valores novos e confirme de novo.", { novos: tela });
    if (cota.liquido <= 0 || pedidos.some((p) => p.cota.liquido <= 0)) throw naoPermitido("sem-valor", "O valor escolhido não cobre a taxa.");
    const { date: semana } = await proximoPix(contaId, transaction);
    const novos = [];
    for (const p of pedidos) {
      const novo = await abrirPix({ autonomo, ganhos: p.ganhos, cota: p.cota, regraVersao: versao, tipo: "antecipado", dia: diaEm(agora()), semana }, transaction);
      await Auditoria.create({ contaId, acao: "pix.antecipar", alvo: novo.id, detalhe: { missoes, centavos: novo.centavos, taxa: p.cota.taxa, pct: p.cota.pct, regraVersao: versao }, ip, em: agora() }, { transaction });
      novos.push(novo);
    }
    return novos;
  });
  const idas = [];
  for (const repasse of repasses) idas.push(await enviar(repasse));
  if (idas.every((x) => x === "falhou")) throw new AppError(502, "pix-falhou", "O Pix não saiu e o valor voltou para os seus ganhos. Confira a sua chave Pix.");
  const [um, ...outros] = await comItens(await Repasse.findAll({ where: { id: repasses.map((r) => r.id) }, order: ["criadoEm", "id"] }));
  return { ...um, ...(outros.length && { outros }) };
}
