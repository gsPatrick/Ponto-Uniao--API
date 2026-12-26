/** A missão no formato exato que as telas leem (mapa, seções 4.2, 4.3 e 15). */
import { nomeDoOferece } from "../../config/conteudo/oferece.js";
import { regrasDe } from "../../config/regras-versoes.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { reais } from "../../utils/horas.js";
import { horaDecimal, momentoEm, somarDias } from "../../utils/tempo.js";
import { NOME } from "../conta-encerrar/apagar-dados.service.js";
import { baseDaMissao } from "../empresa-missoes/valor-da-hora.service.js";
import { regrasDaMissao, regrasDaReserva } from "./regras-da-reserva.service.js";
import { FORA, perdeuLugar } from "./participacao.service.js";

/** Quem excluiu a conta fica nas missões sem nome nem foto. `gone` diz à tela que não há mais o que fazer com ela. */
export const excluiu = (nome) => nome === NOME;
const semVazio = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ""));
function pessoa(m, p, id, nome) {
  return {
    id, name: nome, status: p.situacao, hoursOk: !!p.horasOkEm, rating: p.notaPessoa ?? 0,
    ...semVazio({
      in: p.entradaEm && horaDecimal(p.entradaEm, m.dia, m.fuso), out: p.saidaEm && horaDecimal(p.saidaEm, m.dia, m.fuso),
      manual: p.manual || null, gone: excluiu(nome) || null, byStore: p.pelaLoja || null, value: p.valorCentavos === null ? null : reais(p.valorCentavos ?? 0), was: p.antes, late: p.atrasoMin,
      ratingText: p.notaPessoaTexto, storeRating: p.notaLoja, storeText: p.notaLojaTexto,
      extra: p.extraMin && { hours: p.extraMin / 60, stage: p.extraEstado }, denied: p.negada, issue: p.acerto,
    }),
  };
}
const comum = (m) => ({
  id: m.id, role: m.funcao, place: m.empresa.nome, date: m.dia, start: m.inicioMin / 60, hours: m.duracaoMin / 60, seats: m.vagas,
  rate: reais(m.valorHoraCentavos), bonus: m.adicional, notes: m.notas, address: m.endereco, needs: m.exige, perks: m.oferece, perkNames: m.oferece.map((id) => nomeDoOferece(id, m.conteudoVersao)), canceled: !!m.canceladaEm,
  startsAt: m.inicioEm.toISOString(), // prazos: dia e hora são do lugar, e o celular pode estar em outro fuso
});
/** O dia em que as pessoas passam a ver e reservar, pela regra da publicação. */
const abre = (m) => somarDias(m.dia, -regrasDe(m.regraVersao, m.funcao).RESERVA_DIAS);
/** As regras da missão que a tela da loja precisa mostrar: horas e minutos, como em lib/rules.js. */
function regrasDaLoja(m) {
  const r = regrasDe(m.regraVersao, m.funcao);
  return { CHECKIN_FROM: r.ENTRADA_ANTES_MIN / 60, CHECKOUT_UNTIL: r.SAIDA_ATE_MIN / 60, TOLERANCE: r.TOLERANCIA_MIN / 60, EXTRA_MAX: r.EXTRA_MAX_H, SEATS_MAX: r.VAGAS_MAX };
}
const ocupam = (m) => m.participacoes.filter((p) => !FORA.includes(p.situacao));

/** Para o autônomo: nunca vai código, nome de quem reservou, quem publicou nem a taxa que a empresa paga. */
export function paraAutonomo(m, contaId, { km = null } = {}) {
  const gente = ocupam(m);
  const perdida = !gente.some((p) => p.contaId === contaId) && m.participacoes.findLast((p) => p.contaId === contaId && perdeuLugar(p));
  return {
    ...comum(m), company: "outra", companyId: m.empresaId, unit: m.unidade.nome, unitId: m.unidadeId, km, opensOn: abre(m), ruleVersion: m.regraVersao, rules: regrasDaMissao(regrasDe(m.regraVersao, m.funcao)),
    people: gente.map((p, i) => (p.contaId === contaId ? { ...pessoa(m, p, "voce", p.autonomo.nome), ruleVersion: p.regraVersao, rules: regrasDaReserva(regrasDe(p.regraVersao, m.funcao)) } : { id: `x${i}`, name: "", status: "reservada", hoursOk: false, rating: 0 })),
    lost: perdida ? ["voce"] : [], ...(perdida && { lostRules: regrasDaReserva(regrasDe(perdida.regraVersao, m.funcao)) }),
  };
}
/** Até quando a loja desfaz esta falta, pela regra da reserva. Depois, só a equipe. */
export const desfazerAte = (m, p) => (p.situacao === "falta" && p.faltaEm ? new Date(p.faltaEm.getTime() + regrasDe(p.regraVersao, m.funcao).FALTA_DESFAZER_H * 36e5) : null);
/** Para a loja: a equipe inteira, o código da entrada, a taxa do Ponto União e o dia em que a missão abre para as pessoas. */
export function paraEmpresa(m) {
  return {
    ...comum(m), company: "modelo", unit: m.unidadeId, unitId: m.unidadeId, km: 0, code: decifrarTexto(m.codigoCifrado),
    people: ocupam(m).map((p) => ({ ...pessoa(m, p, p.contaId, p.autonomo.nome), ruleVersion: p.regraVersao, // a suspensão que a falta traz é a do dia da reserva
      ...(p.situacao === "falta" && { undoUntil: desfazerAte(m, p)?.toISOString() ?? null }) })), lost: m.participacoes.filter(perdeuLugar).map((p) => p.contaId),
    by: m.publicadaPorNome, at: momentoEm(m.criadoEm, m.fuso), batch: m.lote, baseRate: reais(baseDaMissao(m)), rateKind: regrasDe(m.regraVersao, m.funcao).VALOR_HORA_TIPO, prepaid: m.pagaAntes, taxa: m.taxaPct ?? 0, ruleVersion: m.regraVersao, rules: regrasDaLoja(m), opensOn: abre(m), settled: !!(m.sobraEm || m.canceladaEm),
  };
}
