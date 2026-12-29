/** Check-out com o código da loja. */
import { agora } from "../../utils/relogio.js";
import { comDia, relogio } from "../../utils/relato.js";
import { diaEm } from "../../utils/tempo.js";
import { exigir, mudar } from "../participacao/participacao.service.js";
import { SOZINHO, abertoSozinho, horasDoRelato, novoAcerto } from "./acerto.service.js";
import { codigoCerto } from "./codigo.service.js";
import { agir, avisarLoja, daFila, daqui, fimDe } from "./minha-parte.service.js";
import { regrasDe } from "../regras/regras.service.js";
import { guardarPosicao, ondeEstava } from "./posicao-na-missao.service.js";

/** A entrada que veio da fila foi para análise: a saída, que vem logo atrás, completa o mesmo acerto. */
async function completar(m, p, ate, registro, transaction) {
  if (!(await abertoSozinho(p, [SOZINHO.entrada], transaction))) return false;
  const relato = { from: p.acerto.from, to: relogio(m, ate), ...comDia(m, p, diaEm(ate, m.fuso)) };
  await mudar(p, { saidaEm: ate, acerto: { ...p.acerto, ...relato, hours: horasDoRelato(m, p, relato) } }, { ...registro, acao: SOZINHO.saida }, transaction);
  return true;
}
export async function sair(quem, id, { code, posicao }) {
  const { conta, feito } = quem;
  const fila = daFila(feito);
  const certo = await codigoCerto(conta.id, id, code, fila);
  return agir(quem, id, async (m, p, transaction) => {
    if (p.saidaEm && ["finalizada", "analise"].includes(p.situacao)) return; // já registrada
    const entrou = p.entradaEm ?? m.inicioEm;
    const limite = daqui(fimDe(m, p), regrasDe(m.regraVersao, m.funcao).SAIDA_ATE_MIN);
    const naJanela = (t) => t >= entrou && t <= limite;
    // Hora que não cabe na missão não serve: vale o fim combinado, ou agora se ela ainda não acabou.
    const informada = feito.foraDoPrazo ? feito.informado : feito.em;
    const ate = informada && naJanela(informada) ? informada : new Date(Math.min(fimDe(m, p), agora()));
    const registro = { por: conta.id, feito, detalhe: { codigoCerto: certo, ...ondeEstava(conta, m, posicao) } };
    if (await completar(m, p, ate, registro, transaction)) return guardarPosicao(conta, m, p, "saida", posicao, transaction);
    exigir(p, ["presente"], ["reservada", "confirmada"].includes(p.situacao) ? "Faça o check-in antes do check-out." : "Agora não dá para fazer o check-out.");

    await guardarPosicao(conta, m, p, "saida", posicao, transaction);
    // Quem entrou sem código passa por análise no fim, como a tela avisou na chegada.
    if (certo && !p.manual && !feito.foraDoPrazo && naJanela(feito.em)) {
      await mudar(p, { situacao: "finalizada", saidaEm: feito.em }, { ...registro, acao: "saiu-da-loja" }, transaction);
      await avisarLoja(m, { modelo: "horas-para-confirmar", permissao: "horas", chave: `conferir:${p.id}` }, transaction);
      return;
    }
    const reason = !certo || p.manual ? "codigo" : fila ? "celular" : "esqueci";
    const acerto = novoAcerto(m, p, { kind: p.manual ? "entrada" : "saida", de: new Date(Math.max(entrou, m.inicioEm)), ate, reason, text: fila ? "Check-out feito sem internet." : "" });
    const h = await mudar(p, { situacao: "analise", saidaEm: ate, acerto }, { ...registro, acao: SOZINHO.saida }, transaction);
    await avisarLoja(m, { modelo: "horarios-informados", permissao: "horas", chave: `acerto:${h.id}` }, transaction);
  });
}
