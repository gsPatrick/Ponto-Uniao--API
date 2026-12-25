/** Um Pix para a pessoa. O pedido é gravado antes de chamar o banco: se cair no meio, dá para perguntar em vez de pagar de novo. */
import { randomUUID } from "node:crypto";
import { Auditoria, Autonomo, Conta, Ganho, Repasse, sequelize } from "../../models/index.js";
import { enviarPix } from "../../providers/pagamentos/index.js";
import { diaPorExtenso } from "../../utils/calendario.js";
import { emReais } from "../../utils/moeda.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { log } from "../../utils/log.js";
import { esconderChave } from "../../utils/pix.js";
import { agora } from "../../utils/relogio.js";
import { avisarPixDevolvido, avisarPixFeito } from "../avisos/avisos-prontos.service.js";
import { passarAdiante } from "../ganhos/repasse-previsto.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { anotarProblema } from "./problemas.service.js";
import { tentarEmail } from "../emails/emails.service.js";

/** Tudo o que mexe no dinheiro de uma pessoa entra nesta fila: antecipar, reter, repassar, trocar a chave. */
export const travarCarteira = (contaId, transaction) => Autonomo.findByPk(contaId, { lock: true, transaction });
export const chaveDe = (autonomo) => decifrarTexto(autonomo?.pixCifrado);

/** Grava o pedido e prende os ganhos. `centavos` é o que chega na conta: a soma menos a taxa. `cota` e `regraVersao` vêm com a antecipação e nunca são refeitas; os outros Pix gravam a versão de agora. */
export async function abrirPix({ autonomo, ganhos = [], bruto = ganhos.reduce((t, g) => t + g.centavos, 0), tipo, dia, semana = null, idExterno, cota, regraVersao }, transaction) {
  const id = randomUUID();
  const taxa = cota?.taxa ?? 0;
  const versao = regraVersao ?? (await regrasAgora(transaction)).versao;
  const repasse = await Repasse.create({
    id, contaId: autonomo.contaId, dia, tipo, semana, centavos: bruto - taxa, taxaCentavos: taxa, situacao: "enviando", motivo: "", previstoEm: cota?.previstoEm ?? null, regraVersao: versao,
    idExterno: idExterno ?? `pix-${id}-1`, chaveMascarada: esconderChave(chaveDe(autonomo)),
  }, { transaction });
  if (ganhos.length) await Ganho.update({ repasseId: id }, { where: { id: ganhos.map((g) => g.id), repasseId: null }, transaction });
  return repasse;
}
/** Chama o banco, sempre fora da transação. Sem resposta, continua `enviando` e a conferência resolve. */
export async function enviar(repasse) {
  const autonomo = await Autonomo.findByPk(repasse.contaId);
  const chave = chaveDe(autonomo);
  if (esconderChave(chave) !== repasse.chaveMascarada) return aplicarPix({ id: repasse.idExterno, situacao: "falhou", motivo: "A chave Pix mudou antes do envio." });
  let resposta;
  try { resposta = await enviarPix({ id: repasse.idExterno, centavos: repasse.centavos, tipo: autonomo.pixTipo, chave }); } catch (e) {
    log.error({ repasse: repasse.id, motivo: e.message }, "banco não respondeu ao Pix");
    return "sem-resposta";
  }
  return aplicarPix({ ...resposta, id: repasse.idExterno });
}
const presos = async (repasse, transaction) => (await Auditoria.findOne({ where: { acao: "pix.falhou", alvo: repasse.id }, order: [["id", "DESC"]], transaction }))?.detalhe.ganhos ?? [];
/** Os ganhos deste Pix que ainda estão livres, para tentar de novo. */
export const livresDe = async (repasse, transaction) => Ganho.findAll({ where: { id: await presos(repasse, transaction), repasseId: null }, transaction });

export async function pagou(r, { id, centavos, em }, transaction) {
  if (r.situacao === "pago") return "repetido";
  if (centavos != null && centavos !== r.centavos) { await anotarProblema("pix-valor", id, { esperado: r.centavos, veio: centavos }, transaction); return "divergente"; }
  if (r.situacao === "falhou") {
    // O banco tinha dito que falhou e agora diz que pagou. Só vale se os ganhos ainda não foram por outro Pix.
    const [ids, livres] = [await presos(r, transaction), await livresDe(r, transaction)];
    if (livres.length !== ids.length) { await anotarProblema("pix-em-dobro", id, { centavos: r.centavos, conta: r.contaId }, transaction); return "divergente"; }
    if (ids.length) await Ganho.update({ repasseId: r.id }, { where: { id: ids }, transaction });
  }
  await r.update({ situacao: "pago", motivo: "", pagoEm: em ?? agora() }, { transaction });
  await avisarPixFeito(r, transaction);
  return "pago";
}
async function falhou(r, { id, motivo = "" }, transaction) {
  if (r.situacao === "pago") { await anotarProblema("pix-contraditorio", id, { motivo }, transaction); return "ignorado"; }
  return r.situacao === "falhou" ? "repetido" : devolver(r, motivo, transaction);
}
/** Os ganhos voltam para o próximo Pix. O valor nunca some: ou está em um Pix que vale, ou está livre. */
export async function devolver(r, motivo, transaction) {
  const ganhos = (await Ganho.findAll({ where: { repasseId: r.id }, attributes: ["id"], transaction })).map((g) => g.id);
  await Auditoria.create({ acao: "pix.falhou", alvo: r.id, detalhe: { ganhos, motivo }, em: agora() }, { transaction });
  await Ganho.update({ repasseId: null }, { where: { repasseId: r.id }, transaction });
  await passarAdiante(r.contaId, transaction);
  await r.update({ situacao: "falhou", motivo, pagoEm: null }, { transaction });
  await avisarPixDevolvido(r, r.idExterno, transaction);
  return "falhou";
}
/** Resposta do banco, na hora ou por aviso. Repetida, atrasada ou fora de ordem, o efeito é um só. */
export async function aplicarPix(resposta) {
  const alvo = await Repasse.findOne({ where: { idExterno: resposta.id }, attributes: ["id", "contaId"] });
  if (!alvo) { await anotarProblema("sem-dono", resposta.id, { tipo: "pix", centavos: resposta.centavos }); return "ignorado"; }
  const resultado = await sequelize.transaction(async (transaction) => {
    await travarCarteira(alvo.contaId, transaction);
    const r = await Repasse.findByPk(alvo.id, { lock: true, transaction });
    if (r.idExterno !== resposta.id) return "ignorado";
    if (resposta.situacao === "pago") return pagou(r, resposta, transaction);
    return resposta.situacao === "falhou" ? falhou(r, resposta, transaction) : "enviando";
  });
  if (resultado === "pago") await comprovante(alvo.id);
  return resultado;
}
export async function comprovante(id) {
  const r = await Repasse.findByPk(id);
  const conta = await Conta.findByPk(r.contaId);
  if (conta.preferencias.comprovante === false || conta.excluidaEm) return;
  await tentarEmail(conta.email, "pix-enviado", { valor: emReais(r.centavos), data: diaPorExtenso(r.dia), chave: r.chaveMascarada });
}
