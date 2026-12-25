/** Durante a missão: entrada e saída sem código, mais tempo, entrada negada e nota. */
import { naoPermitido } from "../../utils/app-error.js";
import { centavosDe } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";
import { excluiu } from "../participacao/missao-formato.service.js";
import { devolver, exigir, mudar } from "../participacao/participacao.service.js";
import { saldoDe } from "../saldo/saldo-lancar.service.js";
import { autor, comecou, entradaAberta, naPessoa, porPessoa, semSaida } from "./agir.service.js";

const contar = (missao, p, h, tipo, titulo, resto, transaction) => avisar({ conta: p.contaId, tipo, titulo, texto: resumoMissao(missao, resto), missao: missao.id, chave: `loja:${h.id}` }, transaction);

export const liberarEntrada = (gestor, alvo, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["reservada", "confirmada"], "A entrada desta pessoa já foi resolvida.");
  if (!entradaAberta(missao, feito.em)) throw naoPermitido("fora-da-hora", feito.em < missao.inicioEm ? "A entrada abre 30 minutos antes do início." : "A missão já terminou. Informe os horários da pessoa.");
  const h = await mudar(p, { situacao: "presente", entradaEm: feito.em, pelaLoja: true }, { ...autor(gestor), acao: "entrada.loja", feito }, transaction);
  await contar(missao, p, h, "evento", "A loja liberou sua entrada", "Boa missão!", transaction);
});
export const registrarSaida = (gestor, alvo, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["presente"], "Esta pessoa não está na loja.");
  if (!comecou(missao, feito.em)) throw naoPermitido("nao-comecou", "A missão ainda não começou.");
  if (semSaida(missao, p, feito.em)) throw naoPermitido("fora-da-hora", "A hora de sair já passou. Informe os horários da pessoa.");
  const saidaEm = feito.em < p.entradaEm ? p.entradaEm : feito.em;
  const h = await mudar(p, { situacao: "finalizada", saidaEm, pelaLoja: true }, { ...autor(gestor), acao: "saida.loja", feito }, transaction);
  await contar(missao, p, h, "evento", "A loja registrou sua saída", "", transaction);
});
/** A loja pede, a pessoa decide. O saldo só sai quando ela aceita. */
export const pedirExtra = (gestor, alvo, horas, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["presente"], "Só dá para pedir mais tempo a quem está na loja.");
  if (!comecou(missao, agora())) throw naoPermitido("nao-comecou", "A missão ainda não começou.");
  if (semSaida(missao, p, agora())) throw naoPermitido("fora-da-hora", "A hora de sair já passou.");
  if (p.extraEstado) throw naoPermitido("extra-pedida", "Você já pediu mais tempo a esta pessoa.");
  if (missao.pagaAntes && await saldoDe(missao.unidadeId, transaction) < centavosDe(horas * 60, missao.valorHoraCentavos)) throw naoPermitido("saldo-insuficiente", "O saldo desta unidade não cobre esse tempo.");
  const h = await mudar(p, { extraMin: horas * 60, extraEstado: "pedida" }, { ...autor(gestor), acao: "extra.pedir", feito, detalhe: { horas } }, transaction);
  await contar(missao, p, h, "maisTempo", "A loja pediu mais tempo", "Você decide se fica.", transaction);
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
  await contar(missao, p, h, "evento", ok ? "A loja confirmou que você veio" : "A loja discordou", ok ? "Não conta como falta." : "O caso foi para revisão.", transaction);
});
export const avaliarPessoa = (gestor, alvo, { stars, text }, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["finalizada"], "Só dá para avaliar quem terminou a missão.");
  if (excluiu(p.autonomo.nome)) throw naoPermitido("conta-excluida", "Esta pessoa excluiu a conta. Não dá mais para avaliar.");
  if (p.notaPessoa) throw naoPermitido("ja-avaliou", "Você já avaliou esta pessoa.");
  await mudar(p, { notaPessoa: stars, notaPessoaTexto: text, notaPessoaEm: agora() }, { ...autor(gestor), acao: "avaliar", feito, detalhe: { stars } }, transaction);
});
