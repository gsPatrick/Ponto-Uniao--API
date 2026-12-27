/** Sem banco no meio, a equipe olha a própria conta e diz se o Pix da fatura chegou. Só aqui a fatura do modo manual vira paga. */
import { Auditoria, Cobranca, Empresa, Fatura, sequelize } from "../../models/index.js";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { conflito, naoExiste } from "../../utils/app-error.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { situacaoDe } from "../faturas/faturas-lista.service.js";
import { diaEm } from "../../utils/tempo.js";
import { baixarFatura } from "./cobranca-aplicar.service.js";

/** Trava na mesma ordem do aviso do banco: empresa, depois o resto. Assim os dois nunca se cruzam. */
const naFatura = async (id, fn) => {
  const alvo = await Fatura.findByPk(id, { attributes: ["empresaId"] });
  if (!alvo) throw naoExiste("Não encontramos esta fatura.");
  return sequelize.transaction(async (transaction) => {
    const empresa = await Empresa.findByPk(alvo.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const f = await Fatura.findByPk(id, { lock: true, transaction });
    const abertas = await Cobranca.findAll({ where: { faturaId: id, situacao: "aberta" }, order: [["criadoEm", "DESC"]], lock: true, transaction });
    // Um código de banco ainda vale: dar baixa à mão deixaria a empresa pagar de novo.
    if (f.situacao !== "paga" && abertas.some((c) => !provedorDe(c).esperaEquipe)) throw conflito("com-o-banco", "Esta fatura tem um código do banco em aberto. Ela dá baixa sozinha.");
    return fn(f, empresa, abertas, transaction);
  });
};
const tela = (f) => ({ id: f.id, state: situacaoDe(f, diaEm(agora())), pagaEm: f.pagaEm ?? null });

/** Vale também sem a empresa avisar: se o dinheiro apareceu na conta, a fatura está paga. Repetir não muda nada. */
export const confirmarFatura = (equipe, id, { nota = "" } = {}, ip) => naFatura(id, async (f, empresa, abertas, transaction) => {
  if (f.situacao === "paga") return tela(f);
  const em = agora(), c = abertas.find((x) => x.informadaEm) ?? abertas[0];
  if (c) await c.update({ situacao: "paga", pagaEm: em, conferidaEm: em, conferidaPor: equipe.id }, { transaction });
  await Auditoria.create({ contaId: equipe.id, acao: "fatura.confirmar", alvo: id, detalhe: { centavos: f.totalCentavos, nota }, ip, em }, { transaction });
  await baixarFatura(f, empresa, { metodo: "pix", em }, transaction);
  return tela(f);
});
/** A empresa disse que pagou e nada chegou: a fatura continua em aberto, e ela pode pagar ou avisar de novo. */
export const recusarFatura = (equipe, id, { motivo }, ip) => naFatura(id, async (f, _empresa, abertas, transaction) => {
  if (f.situacao === "paga") throw conflito("ja-paga", "Esta fatura já foi paga.");
  const c = abertas.find((x) => x.informadaEm);
  if (!c) throw conflito("nao-informada", "A empresa não avisou que pagou esta fatura.");
  await c.update({ situacao: "recusada", motivo, conferidaEm: agora(), conferidaPor: equipe.id }, { transaction });
  await Auditoria.create({ contaId: equipe.id, acao: "fatura.recusar", alvo: id, detalhe: { motivo }, ip, em: agora() }, { transaction });
  await avisar({ empresa: f.empresaId, unidade: f.unidadeId, permissao: "dinheiro", modelo: "fatura-nao-confirmada", dados: { mes: nomeDoMes(f.competencia).toLowerCase(), motivo }, chave: `fatura-recusada:${c.id}` }, transaction);
  return tela(f);
});
