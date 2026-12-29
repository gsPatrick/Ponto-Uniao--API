/** Check-in, com código ou sem. */
import { Historico } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { exigir, mudar } from "../participacao/participacao.service.js";
import { SOZINHO, novoAcerto } from "./acerto.service.js";
import { codigoCerto } from "./codigo.service.js";
import { abreEntrada, agir, avisarLoja, daFila, fimDe, momento } from "./minha-parte.service.js";
import { exigirCamiseta } from "./camiseta-na-entrada.service.js";
import { exigirPosicao, guardarPosicao, ondeEstava } from "./posicao-na-missao.service.js";

/** A loja marcou falta antes de o registro feito sem internet chegar. A falta fica, mas a prova também, e a loja é avisada. */
async function depoisDaFalta(quem, m, p, detalhe, transaction) {
  await Historico.create({ participacaoId: p.id, de: "falta", para: "falta", por: quem.conta.id, acao: "entrada-depois-da-falta", detalhe, informadoEm: quem.feito.informado, em: agora() }, { transaction });
  await avisarLoja(m, { modelo: "check-in-atrasado", dados: { pessoa: quem.autonomo.nome }, chave: `entrada-falta:${p.id}` }, transaction);
}
export async function entrar(quem, id, { code, manual, posicao }) {
  const { conta, autonomo, feito } = quem;
  const fila = daFila(feito);
  const certo = manual || await codigoCerto(conta.id, id, code, fila);
  return agir(quem, id, async (m, p, transaction) => {
    if (p.situacao === "presente" || (p.entradaEm && ["finalizada", "analise"].includes(p.situacao))) return; // já registrada: pela loja ou pelo mesmo celular
    const abre = abreEntrada(m);
    const fim = fimDe(m, p);
    if (agora() < abre) throw naoPermitido("cedo", `O check-in abre ${momento(m, abre)}.`);
    const naJanela = (t) => t >= abre && t < fim;
    const detalhe = { manual: !!manual, codigoCerto: !!certo, ...ondeEstava(conta, m, posicao) };
    if (p.situacao === "falta" && fila) return depoisDaFalta(quem, m, p, detalhe, transaction);
    exigir(p, ["confirmada"], p.situacao === "reservada" ? "Confirme sua presença antes do check-in." : "Agora não dá para fazer o check-in.");
    exigirCamiseta(p, m, autonomo, "Você ainda não recebeu a camiseta, e ela é obrigatória para começar a missão. Veja o seu pedido em Camiseta ou fale com o suporte.");
    if (!naJanela(feito.em) && !fila) throw naoPermitido("ja-terminou", "Esta missão já terminou. Informe seus horários para receber.");
    exigirPosicao(conta, m, p, posicao, fila);
    await guardarPosicao(conta, m, p, "entrada", posicao, transaction);

    if (certo && !feito.foraDoPrazo && naJanela(feito.em)) {
      await mudar(p, { situacao: "presente", entradaEm: feito.em, manual: !!manual }, { por: conta.id, acao: "entrou", feito, detalhe }, transaction);
      await avisarLoja(m, { modelo: "chegou", dados: { pessoa: autonomo.nome }, chave: `chegou:${p.id}` }, transaction);
      return;
    }
    // Aqui só chega o que veio da fila. A hora do celular entra como informada, e a loja confere.
    const de = [feito.em, feito.informado].find((t) => t && naJanela(t) && !(feito.foraDoPrazo && t === feito.em)) ?? m.inicioEm;
    const acerto = novoAcerto(m, p, { kind: "entrada", de, ate: fim, reason: certo ? "celular" : "codigo", text: "Check-in feito sem internet." });
    const h = await mudar(p, { situacao: "analise", entradaEm: de, manual: !!manual, acerto }, { por: conta.id, acao: SOZINHO.entrada, feito, detalhe }, transaction);
    await avisarLoja(m, { modelo: "horarios-informados", permissao: "horas", chave: `acerto:${h.id}` }, transaction);
  });
}
