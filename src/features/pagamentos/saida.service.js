/**
 * A saída de dinheiro pelo gateway. O que saiu fica; o resto espera, inteiro e com o mesmo id.
 * A Efí não diz qual erro vem quando o limite ou o saldo acaba. Por isso: duas pessoas diferentes recusadas em seguida, sem ser pela chave,
 * ou acesso negado, é problema da conta. A saída para, os donos recebem um e-mail, e um Pix só é tentado de tempos em tempos.
 */
import { Op } from "sequelize";
import { regra } from "../../config/regras.js";
import { Auditoria, CredencialGateway, Repasse, sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { emReais } from "../../utils/moeda.js";
import { log } from "../../utils/log.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaEm, instante } from "../../utils/tempo.js";
import { efiDe } from "../../providers/pagamentos/efi/aberta.js";
import { avisarDonos } from "../equipe-donos/equipe-donos.service.js";
import { consulta } from "../faturas/faturas-lista.service.js";
import { enviar } from "./pix.service.js";

const ativa = (transaction) => CredencialGateway.findOne({ where: { situacao: "ativa" }, transaction, ...(transaction && { lock: true }) });
/** Com o certificado vencido, a Efí nem atende: os Pix esperam o novo, e a tarefa do dia avisa os donos. */
const venceu = (c) => c.certificadoAte <= agora();
/** A saída não aceita nada agora? 429 também passa por aqui, sem parar de verdade: só espera a hora. */
export async function saidaFechada() {
  const c = await ativa();
  return !c || venceu(c) || !!c.saidaParadaEm || c.saidaTentaEm > agora();
}
const POR_QUE = { recusa: "A Efí recusou Pix de duas pessoas seguidas. Pode ser o limite do dia ou o saldo da conta.", acesso: "A Efí negou o acesso. Confira a credencial." };
/** A mudança e o aviso acontecem uma vez, mesmo com várias recusas ao mesmo tempo. */
async function parar(motivo, atual) {
  const numeros = await sequelize.transaction(async (transaction) => {
    const c = await ativa(transaction);
    if (!c || c.saidaParadaEm) return null;
    await c.update({ saidaParadaEm: agora(), saidaMotivo: motivo, saidaTentaEm: daqui({ minutos: regra.SAIDA_TENTA_MIN }) }, { transaction });
    await Repasse.update({ esperaMotivo: "limite" }, { where: { esperaMotivo: "fila" }, transaction });
    await Auditoria.create({ acao: "gateway.saida-parou", alvo: c.id, detalhe: { motivo }, em: agora() }, { transaction });
    const [n] = await consulta(`SELECT count(*) FILTER (WHERE id = :atual OR espera_motivo IN ('limite','recusa'))::int AS esperam, coalesce(sum(centavos) FILTER (WHERE id = :atual OR espera_motivo IN ('limite','recusa')), 0)::bigint AS falta,
      count(*) FILTER (WHERE id <> :atual AND espera_motivo IS NULL AND tentado_em >= :hoje)::int AS sairam FROM repasses WHERE modo = 'automatico'`, { atual, hoje: instante(diaEm(agora()), 0) }, transaction);
    return n;
  });
  if (!numeros) return;
  await avisarDonos("Os Pix pela Efí pararam", `${POR_QUE[motivo]} Saíram hoje: ${numeros.sairam}. Esperam: ${numeros.esperam}, no total de ${emReais(numeros.falta)}. O valor de cada pessoa está guardado, e o sistema tenta de novo a cada ${regra.SAIDA_TENTA_MIN} minutos.`);
}
/** A Efí aceitou um Pix: a conta está boa. */
export async function aceitou() {
  const c = await ativa();
  if (!c || (!c.saidaRecusou && !c.saidaParadaEm && !c.saidaTentaEm)) return;
  await c.update({ saidaRecusou: null, saidaParadaEm: null, saidaMotivo: "", saidaTentaEm: null });
}
/** Recusa certa, sem ser pela chave da pessoa. Devolve por que este Pix espera. */
export async function recusou({ id, contaId }, status) {
  if (status === 429) { await CredencialGateway.update({ saidaTentaEm: daqui({ minutos: 1 }) }, { where: { situacao: "ativa", saidaParadaEm: null } }); return "fila"; }
  if (status === 401 || status === 403) { await parar("acesso", id); return "limite"; }
  const outra = await sequelize.transaction(async (transaction) => {
    const c = await ativa(transaction), antes = c?.saidaRecusou;
    await c?.update({ saidaRecusou: contaId }, { transaction });
    return antes && antes !== contaId;
  });
  if (outra) await parar("recusa", id);
  return "recusa";
}
/** Primeiro a antecipação com o prazo mais perto, depois o Pix da semana mais antigo. */
const naOrdem = (where, extra = [], limit = 1) => Repasse.findAll({ where: { modo: "automatico", situacao: "enviando", ...where }, order: [...extra, sequelize.literal("previsto_em ASC NULLS LAST"), ["dia", "ASC"], ["criadoEm", "ASC"], ["id", "ASC"]], limit });
/** Só um processo tenta: quem marcou a próxima hora é quem vai. */
async function pegarAVez(id) {
  const [n] = await CredencialGateway.update({ saidaTentaEm: daqui({ minutos: regra.SAIDA_TENTA_MIN }) }, { where: { id, saidaParadaEm: { [Op.ne]: null }, saidaTentaEm: { [Op.lte]: agora() } } });
  return n === 1;
}
/** Dois recusados na frente parariam a fila antes dos outros. */
const RECUSADO_POR_ULTIMO = [sequelize.literal("espera_motivo = 'recusa'")];
const TEMPO_MS = 40_000;
/** A cada minuto, e logo depois de abrir os Pix da semana. Parada: um Pix só, na hora marcada. Se ele passar, a fila anda. */
export async function continuarSaida({ ja = false } = {}) {
  const placar = { foram: 0, esperam: 0 }, c = await ativa(), fim = performance.now() + TEMPO_MS;
  if (!c || venceu(c)) return placar;
  if (c.saidaParadaEm) {
    if (ja) await c.update({ saidaTentaEm: agora() });
    if (!(await pegarAVez(c.id))) return placar;
    // Quem ainda não foi recusado vai primeiro: o problema pode ser de uma pessoa só.
    const [um] = await naOrdem({ esperaMotivo: ["limite", "recusa"] }, [sequelize.literal("recusado_em ASC NULLS FIRST")]);
    if (!um) { await aceitou(); return placar; }
    if (["espera", "sem-resposta"].includes(await enviar(um, { sonda: true }))) { placar.esperam += 1; return placar; }
    placar.foram += 1;
  }
  const vistos = [];
  while (performance.now() < fim) {
    const [r] = await naOrdem({ id: { [Op.notIn]: vistos }, [Op.or]: [{ esperaMotivo: ["fila", "limite"] }, { esperaMotivo: "recusa", recusadoEm: { [Op.lte]: daqui({ minutos: -regra.SAIDA_TENTA_MIN }) } }] }, RECUSADO_POR_ULTIMO);
    if (!r || await saidaFechada()) break;
    vistos.push(r.id);
    try { placar[(await enviar(r)) === "espera" ? "esperam" : "foram"] += 1; } catch (e) { log.error({ repasse: r.id, motivo: e.message }, "Pix da fila não saiu"); }
  }
  return placar;
}
/** Antes de a fila andar: o saldo da conta cobre o que vai sair? Só avisa. */
export async function conferirSaldoDaSaida() {
  const c = await ativa(), [{ soma }] = await consulta("SELECT coalesce(sum(centavos), 0)::bigint AS soma FROM repasses WHERE modo = 'automatico' AND situacao = 'enviando' AND espera_motivo IS DISTINCT FROM 'equipe'", {});
  if (!c || !soma) return;
  let saldo; try { saldo = await efiDe({ credencialId: c.id }).saldoNaConta(); } catch (e) { log.error({ motivo: e.message }, "não deu para ler o saldo do gateway"); return; }
  if (saldo < soma) await avisarDonos("O saldo na Efí não cobre os Pix de hoje", `Há ${emReais(saldo)} na conta, e os Pix somam ${emReais(soma)}. Faltam ${emReais(soma - saldo)}. O que não sair fica guardado e sai quando houver saldo.`);
}
/** Para a tela do dono. */
export async function verSaida() {
  const c = await ativa(), linhas = await consulta("SELECT espera_motivo AS motivo, count(*)::int AS quantos, sum(centavos)::bigint AS centavos, min(espera_desde) AS desde FROM repasses WHERE espera_motivo IS NOT NULL GROUP BY 1 ORDER BY 1", {});
  return { parada: !!c?.saidaParadaEm, desde: c?.saidaParadaEm ?? null, motivo: c?.saidaParadaEm ? POR_QUE[c.saidaMotivo] : "", tentaEm: c?.saidaParadaEm ? c.saidaTentaEm : null, esperam: linhas.map((l) => ({ motivo: l.motivo, quantos: l.quantos, total: reais(l.centavos), desde: l.desde })) };
}
