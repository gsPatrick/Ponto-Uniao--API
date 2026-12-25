/** Receber antes. A pessoa manda as missões; o valor é sempre o nosso. */
import { TAXA_ANTECIPACAO_CENTAVOS } from "../../config/regras.js";
import { Auditoria, Repasse, sequelize } from "../../models/index.js";
import { AppError, conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { proximoRepasse } from "../../utils/calendario.js";
import { reais } from "../../utils/horas.js";
import { esconderChave } from "../../utils/pix.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { DENTRO } from "../../utils/valor-sql.js";
import { abrirPix, chaveDe, enviar, travarCarteira } from "../pagamentos/pix.service.js";
import { comItens, consulta, emAberto, ganhoTela } from "./ganhos-lista.service.js";

/** Diz por que cada missão pedida não pode ser antecipada. Sem lista, vale tudo o que pode. */
async function escolher(contaId, missoes, transaction) {
  const livres = await emAberto(contaId, { livres: true }, transaction);
  if (!missoes) return livres;
  const pedidas = [...new Set(missoes)];
  const escolhidas = livres.filter((g) => pedidas.includes(g.missao));
  if (escolhidas.length === pedidas.length) return escolhidas;
  const resto = pedidas.filter((id) => !livres.some((g) => g.missao === id));
  const casos = await consulta(`SELECT p.missao_id, g.id AS ganho, g.repasse_id AS pix FROM participacoes p LEFT JOIN ganhos g ON g.participacao_id = p.id WHERE p.conta_id = :contaId AND p.missao_id IN (:resto) AND ${DENTRO}`, { contaId, resto }, transaction);
  if (casos.length < resto.length) throw naoExiste("Não encontramos esta missão.");
  if (casos.some((c) => c.pix)) throw conflito("ja-paga", "Uma destas missões já foi paga. Atualize a tela.");
  if (casos.some((c) => !c.ganho)) throw naoPermitido("nao-confirmada", "A loja ainda não confirmou as horas de uma destas missões.");
  throw naoPermitido("retida", "Um destes valores está em análise e não pode ser antecipado.");
}
const conta = (ganhos) => {
  const total = ganhos.reduce((t, g) => t + g.centavos, 0);
  const taxa = total ? TAXA_ANTECIPACAO_CENTAVOS : 0;
  return { total, taxa, liquido: total - taxa };
};
export async function previa(autonomo, missoes) {
  const ganhos = await escolher(autonomo.contaId, missoes);
  const { total, taxa, liquido } = conta(ganhos);
  return { items: ganhos.map(ganhoTela), total: reais(total), fee: reais(taxa), net: reais(Math.max(0, liquido)), pix: esconderChave(chaveDe(autonomo)), next: proximoRepasse(diaEm(agora())) };
}
export async function antecipar(contaId, missoes, ip) {
  const repasse = await sequelize.transaction(async (transaction) => {
    const autonomo = await travarCarteira(contaId, transaction);
    if (!autonomo.pixCifrado) throw naoPermitido("sem-chave", "Cadastre a sua chave Pix antes de antecipar.");
    const ganhos = await escolher(contaId, missoes, transaction);
    if (conta(ganhos).liquido <= 0) throw naoPermitido("sem-valor", "O valor escolhido não cobre a taxa.");
    const hoje = diaEm(agora());
    const novo = await abrirPix({ autonomo, ganhos, tipo: "antecipado", dia: hoje, semana: proximoRepasse(hoje) }, transaction);
    await Auditoria.create({ contaId, acao: "pix.antecipar", alvo: novo.id, detalhe: { missoes, centavos: novo.centavos }, ip, em: agora() }, { transaction });
    return novo;
  });
  if ((await enviar(repasse)) === "falhou") throw new AppError(502, "pix-falhou", "O Pix não saiu e o valor voltou para os seus ganhos. Confira a sua chave Pix.");
  return (await comItens([await Repasse.findByPk(repasse.id)]))[0];
}
