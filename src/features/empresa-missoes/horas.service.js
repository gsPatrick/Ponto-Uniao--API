/** Conferência das horas. A tela manda horários; quantas horas valem, só o servidor diz. */
import { invalido, naoPermitido } from "../../utils/app-error.js";
import { combinado, minutosTrabalhados } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, entre, instante, minutosDe, relogioDe } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";
import { acharPessoa, exigir, fechar, mudar } from "../participacao/participacao.service.js";
import { acabou, autor, naMissao, naPessoa, semSaida } from "./agir.service.js";

const [MIN, MEIO_DIA] = [6e4, 720];
export function duracaoTexto(min) {
  const [h, m] = [Math.floor(min / 60), min % 60];
  return m ? `${h ? `${h} h ` : ""}${m} min` : `${h} ${h === 1 ? "hora" : "horas"}`;
}
/** "00:30" em missão das 22h é do dia seguinte; "23:50" em missão da 0h, da véspera. */
export function lerHorarios(missao, from, to) {
  let min = minutosDe(from);
  if (min < missao.inicioMin - MEIO_DIA) min += 1440; else if (min > missao.inicioMin + MEIO_DIA) min -= 1440;
  const entrada = instante(missao.dia, min, missao.fuso);
  return { entrada, saida: new Date(entrada.getTime() + entre(from, to) * MIN), total: entre(from, to) };
}
/** Minutos que valem entre dois horários, recusando o que passa do combinado. */
export function minutosInformados(missao, p, from, to, max = combinado(missao, p)) {
  const h = lerHorarios(missao, from, to);
  const minutos = minutosTrabalhados(missao, p, h);
  if (!h.total || h.total > max) throw naoPermitido("horario", `A saída vem depois da entrada, e o total vai até ${duracaoTexto(max)}.`, { campo: "to" });
  if (!minutos) throw naoPermitido("horario", "Esse horário fica fora da missão.", { campo: "from" });
  return { ...h, minutos };
}
const avisarHoras = (missao, p, titulo, resto, transaction) => avisar({ conta: p.contaId, tipo: "horas", titulo, texto: resumoMissao(missao, resto), missao: missao.id, chave: `horas:${p.id}` }, transaction);
const confirmar = async (gestor, missao, p, feito, transaction) => {
  exigir(p, ["finalizada"], "Só dá para confirmar as horas de quem já terminou.");
  await fechar(missao, p, minutosTrabalhados(missao, p), { ...autor(gestor), acao: "horas.confirmar", feito }, transaction);
  await avisarHoras(missao, p, "A loja confirmou suas horas", "O valor entra no próximo Pix.", transaction);
};
export const confirmarHoras = (gestor, alvo, feito) => naPessoa(gestor, alvo, (missao, p, transaction) => confirmar(gestor, missao, p, feito, transaction));
/** A equipe inteira em um toque. Quem outro gestor já confirmou não impede os demais. */
export const confirmarVarias = (gestor, id, pessoas, feito) => naMissao(gestor, id, async (missao, transaction) => {
  for (const p of pessoas.map((conta) => acharPessoa(missao, conta))) if (!p.horasOkEm) await confirmar(gestor, missao, p, feito, transaction);
});
/** A pessoa veio, mas falta um registro: a loja conta os horários e a conta fecha. */
export const informarHoras = (gestor, alvo, { from, to }, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["reservada", "confirmada", "presente"], "Os horários desta pessoa já foram registrados.");
  if (!(p.situacao === "presente" ? semSaida(missao, p, agora()) : acabou(missao, agora()))) throw naoPermitido("nao-terminou", "Espere a missão terminar para informar os horários.");
  const { entrada, saida, minutos } = minutosInformados(missao, p, from, to);
  if (saida > agora()) throw naoPermitido("horario", "Esse horário ainda não chegou.", { campo: "to" });
  await fechar(missao, p, minutos, { ...autor(gestor), acao: "horas.informar", feito, campos: { entradaEm: entrada, saidaEm: saida, pelaLoja: true } }, transaction);
  await avisarHoras(missao, p, "A loja informou seus horários", "O valor entra no próximo Pix.", transaction);
});

const IGUAL = () => naoPermitido("horario", "Esse já é o tempo contado.", { campo: "to" });
/** A loja discorda do que o check-in registrou. */
function sobreRegistro(missao, p, { from, to, text }) {
  if (p.horasOkEm) throw naoPermitido("horas-confirmadas", "As horas já foram confirmadas.");
  if (!from) throw invalido("dado-invalido", "Escolha o horário.", { campo: "from" });
  const contadas = minutosTrabalhados(missao, p);
  const { minutos } = minutosInformados(missao, p, from, to);
  if (minutos === contadas) throw IGUAL();
  const relogio = (quando, senao) => (quando ? relogioDe((quando - instante(missao.dia, 0, missao.fuso)) / MIN) : relogioDe(senao));
  const entrou = p.entradaEm && (p.entradaEm > missao.inicioEm ? p.entradaEm : missao.inicioEm);
  return { kind: "horario", from: relogio(entrou, missao.inicioMin), to: relogio(p.saidaEm, missao.inicioMin + combinado(missao, p)), hours: contadas / 60, reason: "loja", text, offer: { hours: minutos / 60, from, to } };
}
/** O check-in que veio da fila vai para conferência antes de a pessoa sair: até lá, a saída é só a combinada. */
function jaSaiu(missao, p) {
  if (lerHorarios(missao, p.acerto.from, p.acerto.to).saida > agora()) throw naoPermitido("nao-terminou", "A pessoa ainda está trabalhando. Espere a hora de sair para conferir.");
}
/** A loja discorda do que a pessoa informou. A entrada dela não muda. */
function sobreInformado(missao, p, { to, text }) {
  if (p.acerto.stage !== "loja") throw naoPermitido("situacao", p.acerto.stage === "outro" ? "Você já enviou outro horário. Falta a pessoa responder." : "O caso está em revisão pelo Ponto União.");
  jaSaiu(missao, p);
  const informadas = Math.round(p.acerto.hours * 60);
  const { minutos } = minutosInformados(missao, p, p.acerto.from, to, informadas);
  if (minutos >= informadas) throw IGUAL();
  return { ...p.acerto, offer: { hours: minutos / 60, to, ...(text && { text }) } };
}
export const proporHoras = (gestor, alvo, proposta, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["finalizada", "analise"], "Só dá para mudar o horário de quem já terminou.");
  const acerto = (p.situacao === "analise" ? sobreInformado : sobreRegistro)(missao, p, proposta);
  const h = await mudar(p, { situacao: "analise", acerto: { on: diaEm(agora(), missao.fuso), ...acerto, stage: "outro" } }, { ...autor(gestor), acao: "horas.propor", feito, detalhe: acerto.offer }, transaction);
  await avisar({ conta: p.contaId, tipo: "responder", titulo: "A loja informou outro horário", texto: resumoMissao(missao, "Veja e responda."), missao: missao.id, chave: `responder:${h.id}` }, transaction);
});
/** A loja aceita o que a pessoa informou. */
export const aceitarHorario = (gestor, alvo, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["analise"], "Não há horário para conferir.");
  if (p.acerto.stage !== "loja") throw naoPermitido("situacao", "Este horário não espera mais a resposta da loja.");
  jaSaiu(missao, p);
  await fechar(missao, p, Math.min(Math.round(p.acerto.hours * 60), combinado(missao, p)), { ...autor(gestor), acao: "horarios.aceitar", feito }, transaction);
  await avisarHoras(missao, p, "A loja confirmou suas horas", "O valor entra no próximo Pix.", transaction);
});
