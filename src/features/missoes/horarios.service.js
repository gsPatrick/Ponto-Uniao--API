/** Acerto de horários: a pessoa informa, responde à loja ou pede revisão da equipe. */
import { invalido, naoPermitido } from "../../utils/app-error.js";
import { instantesDoRelato, minutosDoRelato } from "../../utils/relato.js";
import { daqui } from "../../utils/relogio.js";
import { conferirLimite, escolher } from "../conteudo/listas.service.js";
import { exigir, fechar, mudar } from "../participacao/participacao.service.js";
import { SOZINHO, abertoSozinho, acertoDaPessoa } from "./acerto.service.js";
import { agir, avisarLoja, fimDe } from "./minha-parte.service.js";

export const informarHorarios = (quem, id, { from, to, outDay, reason, text }) => agir(quem, id, async (m, p, transaction) => {
  const sozinho = await abertoSozinho(p, Object.values(SOZINHO), transaction);
  if (!sozinho) exigir(p, ["presente", "confirmada"], p.situacao === "analise" ? "Seus horários já foram enviados." : "Esta missão não espera os seus horários.");
  // Sem check-in, só depois do fim: antes disso ela ainda pode fazer o check-in.
  if (p.situacao === "confirmada" && quem.feito.em < fimDe(m, p)) throw naoPermitido("cedo", "A missão ainda não terminou. Faça o check-in ao chegar.");
  const relato = { from, to, outDay };
  if (!minutosDoRelato(m, p, relato)) throw invalido("dado-invalido", "Confira: estes horários não batem com a missão.", { campo: "to" });
  if (instantesDoRelato(m, p, relato).saida > daqui({ minutos: 1 })) throw invalido("dado-invalido", "Esse horário de saída ainda não chegou.", { campo: "to" });
  const kind = sozinho ? p.acerto.kind : p.situacao === "presente" && !p.manual ? "saida" : "entrada";
  const motivo = await escolher("motivos", "acertoDeHoras", reason, { campo: "reason", erro: "Escolha um motivo.", feito: quem.feito }, transaction);
  await conferirLimite("acertoDeHoras", text, "text", transaction, quem.feito);
  const acerto = { ...acertoDaPessoa(m, p, { kind, ...relato, reason: motivo.id, text }), nome: motivo.nome };
  const h = await mudar(p, { situacao: "analise", acerto }, { por: quem.conta.id, acao: "informou-horarios", feito: quem.feito, detalhe: { acerto } }, transaction);
  await avisarLoja(m, { modelo: "horarios-informados", permissao: "horas", chave: `acerto:${h.id}` }, transaction);
});
function exigirProposta(p) {
  exigir(p, ["analise"], "Não há proposta da loja para responder.");
  if (p.acerto?.stage !== "outro" || !p.acerto.offer) throw naoPermitido("situacao", p.acerto?.stage === "revisao" ? "O caso já está em revisão." : "A loja ainda está conferindo.");
}
export const aceitarProposta = (quem, id) => agir(quem, id, async (m, p, transaction) => {
  exigirProposta(p);
  const { from, offer } = p.acerto;
  await fechar(m, p, minutosDoRelato(m, p, { ...offer, from: offer.from || from }), { por: quem.conta.id, acao: "aceitou-proposta", feito: quem.feito }, transaction);
});
export const pedirRevisao = (quem, id) => agir(quem, id, async (m, p, transaction) => {
  exigirProposta(p);
  await mudar(p, { acerto: { ...p.acerto, stage: "revisao" } }, { por: quem.conta.id, acao: "pediu-revisao", feito: quem.feito }, transaction);
});
