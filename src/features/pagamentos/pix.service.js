/** Um Pix para a pessoa. O pedido é gravado antes de chamar o banco: se cair no meio, dá para perguntar em vez de pagar de novo. */
import { randomUUID } from "node:crypto";
import { Auditoria, Autonomo, Conta, Ganho, Repasse, sequelize } from "../../models/index.js";
import { gatewayAtual } from "../../providers/pagamentos/efi/aberta.js";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { diaPorExtenso } from "../../utils/calendario.js";
import { emReais } from "../../utils/moeda.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { log } from "../../utils/log.js";
import { esconderChave } from "../../utils/pix.js";
import { agora } from "../../utils/relogio.js";
import { avisarPixDevolvido, avisarPixFeito } from "../avisos/avisos-prontos.service.js";
import { passarAdiante } from "../ganhos/repasse-previsto.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { alertaDoPix } from "./chave-alerta.service.js";
import { aplicarDevolucao } from "./devolucao.service.js";
import { anotarProblema } from "./problemas.service.js";
import { aceitou, recusou, saidaFechada } from "./saida.service.js";
import { tentarEmail } from "../emails/emails.service.js";

/** Tudo o que mexe no dinheiro de uma pessoa entra nesta fila: antecipar, reter, repassar, trocar a chave. */
export const travarCarteira = (contaId, transaction) => Autonomo.findByPk(contaId, { lock: true, transaction });
export const chaveDe = (autonomo) => decifrarTexto(autonomo?.pixCifrado);

/** Grava o pedido e prende os ganhos. `centavos` é o que chega na conta: a soma menos a taxa. `modo` é o dos ganhos, e diz de que conta sai. `naFila`: quem chama não vai enviar agora. `cota` e `regraVersao` vêm com a antecipação e nunca são refeitas; os outros Pix gravam a versão de agora. */
export async function abrirPix({ autonomo, ganhos = [], bruto = ganhos.reduce((t, g) => t + g.centavos, 0), tipo, dia, semana = null, idExterno, cota, regraVersao, modo = ganhos[0]?.modo ?? "manual", naFila = false }, transaction) {
  // Um Pix sai de uma conta só. O banco também recusa, mas aqui o erro diz o que é.
  if (ganhos.some((g) => (g.modo ?? modo) !== modo)) throw new Error("ganhos de modos diferentes no mesmo Pix");
  const id = randomUUID();
  const taxa = cota?.taxa ?? 0;
  const versao = regraVersao ?? (await regrasAgora(transaction)).versao;
  const repasse = await Repasse.create({
    id, contaId: autonomo.contaId, dia, tipo, semana, centavos: bruto - taxa, taxaCentavos: taxa, situacao: "enviando", motivo: "", previstoEm: cota?.previstoEm ?? null, regraVersao: versao,
    idExterno: idExterno ?? `pix-${id}-1`, chaveMascarada: esconderChave(chaveDe(autonomo)), ...(modo === "automatico" && { ...await gatewayAtual(transaction, { ouUltimo: true }), ...(naFila && { esperaMotivo: "fila", esperaDesde: agora() }) }),
  }, { transaction });
  if (ganhos.length) await Ganho.update({ repasseId: id }, { where: { id: ganhos.map((g) => g.id), repasseId: null }, transaction });
  return repasse;
}
/**
 * A chave trocada depois do pedido é a que recebe, com o MESMO id. Nunca vira falha: uma tentativa anterior pode ter chegado sem resposta,
 * e o valor que voltasse para a carteira sairia outra vez. Com o mesmo id, o banco recusa a segunda.
 */
const comChaveDeAgora = (repasse) => sequelize.transaction(async (transaction) => {
  const autonomo = await travarCarteira(repasse.contaId, transaction), chaveMascarada = esconderChave(chaveDe(autonomo));
  if (chaveMascarada && chaveMascarada !== repasse.chaveMascarada) await repasse.update({ chaveMascarada }, { transaction });
  return autonomo;
});
/** Chama o banco, sempre fora da transação. Sem resposta, continua `enviando` e a conferência resolve. */
export async function enviar(repasse, { sonda = false } = {}) {
  if (repasse.modo === "automatico") return enviarPeloGateway(repasse, sonda);
  const autonomo = await comChaveDeAgora(repasse), chave = chaveDe(autonomo);
  if (!chave) { await anotarProblema("pix-sem-chave", repasse.idExterno, { conta: repasse.contaId }); return "sem-resposta"; }
  let resposta;
  try { resposta = await provedorDe(repasse).enviarPix({ id: repasse.idExterno, centavos: repasse.centavos, tipo: autonomo.pixTipo, chave }); } catch (e) {
    log.error({ repasse: repasse.id, motivo: e.message }, "banco não respondeu ao Pix");
    return "sem-resposta";
  }
  return aplicarPix({ ...resposta, id: repasse.idExterno });
}
const SEM_ESPERA = { esperaMotivo: null, esperaDesde: null };
const RECENTE_MIN = 10; // uma tentativa sem resposta ainda pode aparecer no banco
const esperar = (r, motivo, transaction) => r.update({ esperaMotivo: motivo, esperaDesde: r.esperaMotivo === motivo ? r.esperaDesde : agora() }, { transaction });
/**
 * Decide e marca a tentativa antes de chamar: se cair no meio, `tentado_em` diz que só a Efí sabe o que houve.
 * Chave trocada há pouco espera a equipe, mesmo aqui. Saída parada: só a sonda passa.
 */
const prepararSaida = (repasse, sonda, fechada) => sequelize.transaction(async (transaction) => {
  const autonomo = await travarCarteira(repasse.contaId, transaction), r = await Repasse.findByPk(repasse.id, { lock: true, transaction }), chave = chaveDe(autonomo);
  if (r.situacao !== "enviando" || r.esperaMotivo === "equipe") return null;
  if (!chave) { await anotarProblema("pix-sem-chave", r.idExterno, { conta: r.contaId }, transaction); return null; }
  const alerta = await alertaDoPix(r.id, transaction);
  if (alerta && r.chaveConferidaEm?.getTime() !== alerta.trocadaEm.getTime()) { await esperar(r, "chave", transaction); return null; }
  if (fechada && !sonda) { await esperar(r, "limite", transaction); return null; }
  const antes = r.tentadoEm, { cpfCifrado } = await Conta.findByPk(r.contaId, { attributes: ["cpfCifrado"], transaction });
  const desde = r.esperaDesde;
  await r.update({ ...SEM_ESPERA, tentadoEm: agora(), chaveMascarada: esconderChave(chave) }, { transaction });
  return { r, antes, desde, pedido: { id: r.idExterno, centavos: r.centavos, tipo: autonomo.pixTipo, chave, ...(cpfCifrado && { cpf: decifrarTexto(cpfCifrado) }) } };
});
/** Devolve: enviando, pago, falhou, sem-resposta ou espera. */
async function enviarPeloGateway(repasse, sonda) {
  const pronto = await prepararSaida(repasse, sonda, await saidaFechada());
  if (!pronto) return "espera";
  const { r, antes, desde, pedido } = pronto;
  let resposta;
  try { resposta = await provedorDe(r).enviarPix(pedido); } catch (e) {
    log.error({ repasse: r.id, motivo: e.message }, "o gateway não aceitou o Pix");
    // Dúvida: pode ter saído. A conferência pergunta antes de repetir.
    if (e.incerto || (e.name !== "ErroDaEfi" && e.code !== "sem-gateway")) return "sem-resposta";
    const motivo = e.name === "ErroDaEfi" ? await recusou(r, e.status) : "recusa";
    await sequelize.transaction(async (transaction) => {
      const x = await Repasse.findByPk(r.id, { lock: true, transaction });
      // Recusa certa não deixa nada lá: `tentado_em` volta ao que era.
      if (x.situacao === "enviando" && x.idExterno === r.idExterno) await x.update({ esperaMotivo: motivo, esperaDesde: desde ?? agora(), tentadoEm: antes, ...(motivo === "recusa" && { recusadoEm: agora() }) }, { transaction });
    });
    return "espera";
  }
  // A chave foi recusada, mas uma tentativa de agora há pouco ainda pode aparecer: não devolve o valor antes de ter certeza.
  if (resposta.situacao === "falhou" && antes > new Date(agora() - RECENTE_MIN * 6e4)) { await Repasse.update({ tentadoEm: antes }, { where: { id: r.id, idExterno: r.idExterno } }); return "sem-resposta"; }
  if (resposta.situacao !== "falhou") await aceitou();
  return aplicarPix({ ...resposta, id: r.idExterno });
}
const presos = async (repasse, transaction) => (await Auditoria.findOne({ where: { acao: "pix.falhou", alvo: repasse.id }, order: [["id", "DESC"]], transaction }))?.detalhe.ganhos ?? [];
/** Os ganhos deste Pix que ainda estão livres, para tentar de novo. */
export const livresDe = async (repasse, transaction) => Ganho.findAll({ where: { id: await presos(repasse, transaction), repasseId: null }, transaction });

export async function pagou(r, { id, centavos, em, fimAFim }, transaction) {
  // Pago e devolvido: a Efí continua dizendo que pagou, e o valor já voltou para a pessoa.
  if (r.situacao === "pago" || r.devolvidoEm) return "repetido";
  if (centavos != null && centavos !== r.centavos) { await anotarProblema("pix-valor", id, { esperado: r.centavos, veio: centavos }, transaction); return "divergente"; }
  if (r.situacao === "falhou") {
    // O banco tinha dito que falhou e agora diz que pagou. Só vale se os ganhos ainda não foram por outro Pix.
    const [ids, livres] = [await presos(r, transaction), await livresDe(r, transaction)];
    if (livres.length !== ids.length) { await anotarProblema("pix-em-dobro", id, { centavos: r.centavos, conta: r.contaId }, transaction); return "divergente"; }
    if (ids.length) await Ganho.update({ repasseId: r.id }, { where: { id: ids }, transaction });
  }
  await r.update({ ...SEM_ESPERA, situacao: "pago", motivo: "", pagoEm: em ?? agora(), ...(fimAFim && { fimAFim }) }, { transaction });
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
  await r.update({ ...SEM_ESPERA, situacao: "falhou", motivo, pagoEm: null }, { transaction });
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
  if (resposta.situacao === "pago" && resposta.devolvido) return aplicarDevolucao(alvo.id, resposta.id, resposta.devolvido);
  return resultado;
}
export async function comprovante(id) {
  const r = await Repasse.findByPk(id);
  const conta = await Conta.findByPk(r.contaId);
  if (conta.preferencias.comprovante === false || conta.excluidaEm) return;
  await tentarEmail(conta.email, "pix-enviado", { valor: emReais(r.centavos), data: diaPorExtenso(r.dia), chave: r.chaveMascarada }, { conta: conta.id });
}
