/** Durante a missão: entrada e saída sem código, mais tempo, entrada negada e nota. */
import { horas as emHoras } from "../../config/regras-texto/escrever.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { custoDe } from "../../utils/taxa.js";
import { avisar } from "../avisos/avisar.service.js";
import { exigirCamiseta } from "../missoes/camiseta-na-entrada.service.js";
import { horarioOcupado } from "../missoes/horario-ocupado.service.js";
import { missaoEscrita } from "../participacao/missao-textos.service.js";
import { excluiu } from "../participacao/missao-formato.service.js";
import { devolver, exigir, mudar } from "../participacao/participacao.service.js";
import { regrasDe } from "../regras/regras.service.js";
import { saldoDe } from "../saldo/saldo-lancar.service.js";
import { turmaNoHorario } from "../turmas/turmas.service.js";
import { autor, comecou, entradaAberta, naPessoa, porPessoa, semSaida } from "./agir.service.js";

const quandoAbre = (min) => (min ? `${emHoras(min / 60)} antes do início` : "na hora do início");
const contar = (missao, p, h, modelo, transaction) => avisar({ conta: p.contaId, modelo, dados: { missao: missaoEscrita(missao) }, missao: missao.id, chave: `loja:${h.id}` }, transaction);

export const liberarEntrada = (gestor, alvo, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["reservada", "confirmada"], "A entrada desta pessoa já foi resolvida.");
  if (!entradaAberta(missao, feito.em)) throw naoPermitido("fora-da-hora", feito.em < missao.inicioEm ? `A entrada abre ${quandoAbre(regrasDe(missao.regraVersao, missao.funcao).ENTRADA_ANTES_MIN)}.` : "A missão já terminou. Informe os horários da pessoa.");
  exigirCamiseta(p, missao, p.autonomo, "Esta pessoa ainda não recebeu a camiseta, que é obrigatória para começar. Fale com o suporte.");
  const h = await mudar(p, { situacao: "presente", entradaEm: feito.em, pelaLoja: true }, { ...autor(gestor), acao: "entrada.loja", feito }, transaction);
  await contar(missao, p, h, "entrada-liberada", transaction);
});
export const registrarSaida = (gestor, alvo, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["presente"], "Esta pessoa não está na loja.");
  if (!comecou(missao, feito.em)) throw naoPermitido("nao-comecou", "A missão ainda não começou.");
  if (semSaida(missao, p, feito.em)) throw naoPermitido("fora-da-hora", "A hora de sair já passou. Informe os horários da pessoa.");
  const saidaEm = feito.em < p.entradaEm ? p.entradaEm : feito.em;
  const h = await mudar(p, { situacao: "finalizada", saidaEm, pelaLoja: true }, { ...autor(gestor), acao: "saida.loja", feito }, transaction);
  await contar(missao, p, h, "saida-registrada", transaction);
});
/** A loja pede, a pessoa decide. O saldo só sai quando ela aceita. Se bate com outra missão ou com um curso presencial, a loja lê a mesma recusa e não sabe o motivo. */
export const pedirExtra = (gestor, alvo, horas, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["presente"], "Só dá para pedir mais tempo a quem está na loja.");
  if (!comecou(missao, agora())) throw naoPermitido("nao-comecou", "A missão ainda não começou.");
  if (semSaida(missao, p, agora())) throw naoPermitido("fora-da-hora", "A hora de sair já passou.");
  const { EXTRA_MAX_H } = regrasDe(missao.regraVersao, missao.funcao);
  if (horas > EXTRA_MAX_H) throw naoPermitido("extra-demais", EXTRA_MAX_H ? `Dá para pedir até ${emHoras(EXTRA_MAX_H)} a mais.` : "Esta missão não aceita hora extra.", { campo: "hours" });
  if (p.extraEstado) throw naoPermitido("extra-pedida", "Você já pediu mais tempo a esta pessoa.");
  const aMais = { id: missao.id, inicioEm: missao.fimEm, fimEm: new Date(missao.fimEm.getTime() + horas * 36e5) };
  if (await horarioOcupado(p.contaId, aMais, transaction) || await turmaNoHorario(p.contaId, aMais, transaction)) throw naoPermitido("sem-disponibilidade", "A pessoa não tem disponibilidade neste horário.");
  if (missao.pagaAntes && await saldoDe(missao.unidadeId, transaction, missao.modo) < custoDe(missao, missao.duracaoMin + horas * 60) - porPessoa(missao)) throw naoPermitido("saldo-insuficiente", "O saldo desta unidade não cobre esse tempo.");
  const h = await mudar(p, { extraMin: horas * 60, extraEstado: "pedida" }, { ...autor(gestor), acao: "extra.pedir", feito, detalhe: { horas } }, transaction);
  await contar(missao, p, h, "mais-tempo", transaction);
});
/** Confirmada pela loja, não é falta e o lugar volta para o saldo. Se ela discorda, a equipe decide. */
export async function acertarNegada(missao, p, { por, porNome, feito, acao, negada = {} }, transaction) {
  const h = await mudar(p, { negada: { ...p.negada, ...negada, stage: "certa" } }, { por, acao, feito }, transaction);
  await devolver(missao, porPessoa(missao), "Entrada não liberada", { chave: `negada:${h.id}`, por: porNome, participacaoId: p.id }, transaction);
  return h;
}
export const responderNegada = (gestor, alvo, ok, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["barrada"], "Esta pessoa não teve a entrada negada.");
  if (p.negada?.stage !== "loja") throw naoPermitido("situacao", "Você já respondeu sobre esta entrada.");
  const quem = { ...autor(gestor), acao: ok ? "negada.confirmar" : "negada.discordar", feito };
  const h = ok ? await acertarNegada(missao, p, quem, transaction) : await mudar(p, { negada: { ...p.negada, stage: "revisao" } }, quem, transaction);
  await contar(missao, p, h, ok ? "veio-confirmado" : "veio-discordou", transaction);
});
export const avaliarPessoa = (gestor, alvo, { stars, text }, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["finalizada"], "Só dá para avaliar quem terminou a missão.");
  if (excluiu(p.autonomo.nome)) throw naoPermitido("conta-excluida", "Esta pessoa excluiu a conta. Não dá mais para avaliar.");
  if (p.notaPessoa) throw naoPermitido("ja-avaliou", "Você já avaliou esta pessoa.");
  await mudar(p, { notaPessoa: stars, notaPessoaTexto: text, notaPessoaEm: agora() }, { ...autor(gestor), acao: "avaliar", feito, detalhe: { stars } }, transaction);
});
