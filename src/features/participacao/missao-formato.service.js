/** A missão no formato exato que as telas leem (mapa, seções 4.2, 4.3 e 15). */
import { decifrarTexto } from "../../utils/cripto.js";
import { reais } from "../../utils/horas.js";
import { horaDecimal, momentoEm } from "../../utils/tempo.js";
import { NOME } from "../conta-encerrar/apagar-dados.service.js";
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
  rate: reais(m.valorHoraCentavos), bonus: m.adicional, notes: m.notas, address: m.endereco, needs: m.exige, perks: m.oferece, canceled: !!m.canceladaEm,
  startsAt: m.inicioEm.toISOString(), // prazos: dia e hora são do lugar, e o celular pode estar em outro fuso
});
const ocupam = (m) => m.participacoes.filter((p) => !FORA.includes(p.situacao));

/** Para o autônomo: nunca vai código, nome de quem reservou nem quem publicou. */
export function paraAutonomo(m, contaId, { km = null } = {}) {
  const gente = ocupam(m);
  const perdeu = !gente.some((p) => p.contaId === contaId) && m.participacoes.some((p) => p.contaId === contaId && perdeuLugar(p));
  return {
    ...comum(m), company: "outra", companyId: m.empresaId, unit: m.unidade.nome, unitId: m.unidadeId, km,
    people: gente.map((p, i) => (p.contaId === contaId ? pessoa(m, p, "voce", p.autonomo.nome) : { id: `x${i}`, name: "", status: "reservada", hoursOk: false, rating: 0 })),
    lost: perdeu ? ["voce"] : [],
  };
}
/** Para a loja: a equipe inteira, e o código da entrada. */
export function paraEmpresa(m) {
  return {
    ...comum(m), company: "modelo", unit: m.unidadeId, unitId: m.unidadeId, km: 0, code: decifrarTexto(m.codigoCifrado),
    people: ocupam(m).map((p) => pessoa(m, p, p.contaId, p.autonomo.nome)), lost: m.participacoes.filter(perdeuLugar).map((p) => p.contaId),
    by: m.publicadaPorNome, at: momentoEm(m.criadoEm, m.fuso), batch: m.lote, prepaid: m.pagaAntes, settled: !!(m.sobraEm || m.canceladaEm),
  };
}
