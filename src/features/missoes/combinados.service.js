/** O que a pessoa e a loja combinam na hora: atraso, entrada negada, hora extra e a nota da loja. */
import { regrasDe } from "../../config/regras-versoes.js";
import { Autonomo } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { custoDe } from "../../utils/taxa.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { conferirLimite, escolher } from "../conteudo/listas.service.js";
import { devolver, exigir, mudar } from "../participacao/participacao.service.js";
import { turmaNoHorario } from "../turmas/turmas.service.js";
import { horarioOcupado } from "./horario-ocupado.service.js";
import { abreEntrada, agir, avisarLoja, daqui, faltam, fimDe, momento } from "./minha-parte.service.js";
import { OCUPAM_HORARIO } from "./missoes.constants.js";

const acabou = () => naoPermitido("ja-terminou", "Esta missão já terminou.");

export const avisarAtraso = (quem, id, minutos) => agir(quem, id, async (m, p, transaction) => {
  const { conta, autonomo, feito } = quem;
  exigir(p, ["confirmada"], p.situacao === "reservada" ? "Confirme sua presença antes de avisar o atraso." : "Agora não dá para avisar atraso.");
  const { CANCELA_ATE_H } = regrasDe(p.regraVersao, m.funcao);
  if (faltam(m, feito.em) > CANCELA_ATE_H * 60) throw naoPermitido("cedo", `Você pode avisar atraso a partir de ${momento(m, daqui(m.inicioEm, -CANCELA_ATE_H * 60))}.`);
  if (feito.em >= fimDe(m, p)) throw acabou();
  if (p.atrasoMin === minutos) return;
  await mudar(p, { atrasoMin: minutos }, { por: conta.id, acao: "avisou-atraso", feito, detalhe: { minutos } }, transaction);
  await avisarLoja(m, { modelo: "atraso", dados: { pessoa: autonomo.nome, minutos } }, transaction);
});
export const contarEntradaNegada = (quem, id, { reason, text }) => agir(quem, id, async (m, p, transaction) => {
  const { conta, autonomo, feito } = quem;
  if (p.situacao === "barrada") return; // o celular repetiu
  exigir(p, ["confirmada"], "Agora não dá para registrar isso. Se precisar, relate um problema.");
  if (agora() < abreEntrada(m) || (!feito.foraDoPrazo && feito.em < abreEntrada(m))) throw naoPermitido("cedo", `O check-in abre ${momento(m, abreEntrada(m))}.`);
  // Fora do prazo da fila, a loja ainda pode responder: não se perde o relato.
  if (!feito.foraDoPrazo && feito.em >= fimDe(m, p)) throw acabou();
  const motivo = await escolher("motivos", "entradaNegada", reason, { campo: "reason", erro: "Escolha um motivo.", feito }, transaction);
  await conferirLimite("entradaNegada", text, "text", transaction, feito);
  const negada = { reason: motivo.id, nome: motivo.nome, text, on: diaEm(feito.em, m.fuso), stage: "loja" };
  await mudar(p, { situacao: "barrada", negada }, { por: conta.id, acao: "entrada-negada", feito, detalhe: { negada } }, transaction);
  await avisarLoja(m, { modelo: "nao-entrou", dados: { pessoa: autonomo.nome } }, transaction);
});
/** Quem reservou outra missão no meio não pode aceitar: o pedido continua aberto, e só a pessoa fica sabendo com qual bate. */
export const responderExtra = (quem, id, ok) => agir(quem, id, async (m, p, transaction) => {
  const { conta, autonomo, feito } = quem;
  const estado = ok ? "aceita" : "recusada";
  if (p.extraEstado === estado) return;
  if (p.extraEstado !== "pedida") throw naoPermitido("situacao", p.extraEstado ? "Você já respondeu este pedido." : "A loja não pediu mais tempo nesta missão.");
  exigir(p, OCUPAM_HORARIO, "Esta missão já foi encerrada.");
  if (feito.em >= fimDe(m, p)) throw acabou();
  if (ok) {
    await Autonomo.findByPk(conta.id, { lock: true, transaction }); // a reserva trava a mesma linha: as duas ações entram em fila
    const choque = await horarioOcupado(conta.id, { id: m.id, inicioEm: m.fimEm, fimEm: daqui(m.fimEm, p.extraMin) }, transaction);
    if (choque) throw naoPermitido("horario-ocupado", `Você já tem uma missão neste horário: ${choque.text}. Para ficar mais, cancele a outra antes.`, { choque });
    const turma = await turmaNoHorario(conta.id, { inicioEm: m.fimEm, fimEm: daqui(m.fimEm, p.extraMin) }, transaction);
    if (turma) throw naoPermitido("horario-de-turma", `Você tem uma turma neste horário: ${turma.text}. Para ficar mais, cancele a inscrição antes.`, { choqueTurma: turma });
  }
  const h = await mudar(p, { extraEstado: estado }, { por: conta.id, acao: ok ? "aceitou-extra" : "recusou-extra", feito, detalhe: { minutos: p.extraMin } }, transaction);
  // A loja conferiu o saldo ao pedir. A pessoa já ficou trabalhando: a cobrança não pode ser recusada agora.
  if (ok) await devolver(m, custoDe(m, m.duracaoMin) - custoDe(m, m.duracaoMin + p.extraMin), "Hora extra", { chave: `extra:${h.id}`, participacaoId: p.id, podeFaltar: true }, transaction);
  await avisarLoja(m, { modelo: ok ? "aceitou-ficar" : "nao-pode-ficar", dados: { pessoa: autonomo.nome } }, transaction);
  return { choque: null };
});
/** stars 0 é "agora não": sai da frente, e dá para avaliar depois. */
export const avaliarLoja = (quem, id, { stars, text }) => agir(quem, id, async (m, p, transaction) => {
  exigir(p, ["finalizada"], "Você avalia a loja depois de terminar a missão.");
  if (p.notaLoja) { if (p.notaLoja === stars && p.notaLojaTexto === text) return; throw naoPermitido("ja-avaliada", "Você já avaliou esta loja nesta missão."); }
  await mudar(p, { notaLoja: stars, notaLojaTexto: text, notaLojaEm: quem.feito.em }, { por: quem.conta.id, acao: "avaliou-loja", feito: quem.feito, detalhe: { stars } }, transaction);
});
