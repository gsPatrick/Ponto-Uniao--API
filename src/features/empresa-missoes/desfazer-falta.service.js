/** Desfazer uma falta marcada por engano. A loja tem prazo; a equipe do Ponto União, não. A conta é uma só. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { Auditoria, Participacao, Suspensao, sequelize } from "../../models/index.js";
import { invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { diaMes } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { diaEHora } from "../avisos/avisos-prontos.service.js";
import { pedaco } from "../avisos/avisos-textos.service.js";
import { desfazerAte } from "../participacao/missao-formato.service.js";
import { horario, missaoEscrita } from "../participacao/missao-textos.service.js";
import { CAIU, comMissao, devolver, exigir, mudar } from "../participacao/participacao.service.js";
import { suspensaoAtiva } from "../suspensao/suspensao.service.js";
import { autor, naPessoa, porPessoa } from "./agir.service.js";
import { refazerSuspensoes, travarFaltas } from "./suspensao-da-falta.service.js";

const MOTIVO_MIN = 10, MOSTRA = 3;
/** As reservas que caíram desde esta falta e ainda dá tempo de fazer. Não voltam sozinhas: o lugar pode ser de outra pessoa. */
const queCairam = (contaId, desde, transaction) => sequelize.query(`SELECT m.id, m.funcao, m.dia::text AS dia, m.inicio_min AS "inicioMin", m.duracao_min AS "duracaoMin" FROM participacoes p JOIN missoes m ON m.id = p.missao_id
  WHERE p.conta_id = :contaId AND p.situacao = 'perdeu' AND p.antes = :caiu AND m.cancelada_em IS NULL AND m.inicio_em > :agora
    AND EXISTS (SELECT 1 FROM participacao_historico h WHERE h.participacao_id = p.id AND h.acao = 'suspensao' AND h.em >= :desde)
  ORDER BY m.inicio_em`, { replacements: { contaId, desde, caiu: CAIU, agora: agora() }, type: QueryTypes.SELECT, transaction });
async function textoDasQueCairam(lista, livre, transaction) {
  if (!lista.length) return "";
  const nomes = lista.slice(0, MOSTRA).map((m) => `${funcao(m.funcao).nome}, ${diaMes(m.dia)}, ${horario(m)}`);
  const resto = lista.length - nomes.length;
  const caiu = await pedaco(lista.length === 1 ? "reserva-desfeita" : "reservas-desfeitas", { reservas: `${nomes.join("; ")}${resto ? `; e mais ${resto}` : ""}` }, transaction);
  return livre ? `${caiu} ${await pedaco("reservar-de-novo", {}, transaction)}` : caiu;
}
/** Cobra de novo mesmo sem saldo: a pessoa não pode ficar com a falta por causa do dinheiro da loja. */
async function desfazer(missao, p, { por, porNome, feito, acao, modelo, motivo = "", ip }, transaction) {
  await travarFaltas(p.contaId, transaction);
  const marcadaEm = p.faltaEm ?? missao.fimEm;
  const h = await mudar(p, { situacao: p.antes || "confirmada", antes: null, faltaEm: null }, { por, acao, feito, detalhe: motivo ? { motivo } : {} }, transaction);
  await devolver(missao, -porPessoa(missao), "Falta desfeita", { chave: `falta:${h.id}`, por: porNome, participacaoId: p.id, podeFaltar: true }, transaction);
  await Suspensao.update({ encerradaEm: agora(), encerradaMotivo: "desfeita" }, { where: { participacaoId: p.id, encerradaEm: null }, transaction });
  const encurtadas = await refazerSuspensoes(p.contaId, transaction);
  const outra = await suspensaoAtiva(p.contaId, transaction);
  const caidas = await queCairam(p.contaId, marcadaEm, transaction);
  const situacao = outra ? await pedaco("outra-suspensao", { ate: diaEHora(outra.fimEm, missao.fuso) }, transaction) : await pedaco("pode-reservar", {}, transaction);
  await avisar({ conta: p.contaId, modelo, dados: { missao: missaoEscrita(missao), motivo, situacao, reservas: await textoDasQueCairam(caidas, !outra, transaction) }, missao: missao.id, chave: `falta:${h.id}` }, transaction);
  await Auditoria.create({ contaId: por, acao, alvo: p.id, detalhe: { missao: missao.id, pessoa: p.contaId, marcadaEm, encurtadas, caidas: caidas.map((m) => m.id), ...(motivo && { motivo }) }, ip }, { transaction });
  return h;
}
const temFalta = (p) => exigir(p, ["falta"], "Esta pessoa não tem falta para desfazer.");

export const desfazerFalta = (gestor, alvo, feito, ip) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  temFalta(p);
  const ate = desfazerAte(missao, p);
  // Desfeita a tempo, sem internet, vale mesmo que chegue depois.
  if (!ate || feito.em > ate) throw naoPermitido("prazo-desfazer", `O prazo para desfazer esta falta terminou${ate ? ` em ${diaEHora(ate, missao.fuso)}` : ""}. Fale com o suporte.`, { ate: ate?.toISOString() ?? null });
  await desfazer(missao, p, { ...autor(gestor), feito, acao: "falta.desfazer", modelo: "falta-desfeita-loja", ip }, transaction);
});
/** Para o painel: sem prazo, com motivo obrigatório, que os dois lados leem. `equipe` é a conta de quem decidiu. Devolve { id, status }. */
export async function desfazerFaltaPelaEquipe(equipe, participacaoId, { motivo }, ip) {
  const texto = String(motivo ?? "").trim();
  if (texto.length < MOTIVO_MIN) throw invalido("dado-invalido", `Explique em pelo menos ${MOTIVO_MIN} letras. Os dois lados vão ler.`, { campo: "motivo" });
  const alvo = await Participacao.findByPk(participacaoId, { attributes: ["missaoId"] });
  if (!alvo) throw naoExiste("Não encontramos este caso.");
  return comMissao(alvo.missaoId, async (missao, transaction) => {
    const p = missao.participacoes.find((x) => x.id === participacaoId);
    temFalta(p);
    if (missao.canceladaEm) throw naoPermitido("missao-cancelada", "Esta missão foi cancelada.");
    const h = await desfazer(missao, p, { por: equipe.id, porNome: "Ponto União", acao: "falta.desfazer.equipe", modelo: "falta-desfeita-equipe", motivo: /[.!?]$/.test(texto) ? texto : `${texto}.`, ip }, transaction);
    await avisar({ empresa: missao.empresaId, unidade: missao.unidadeId, permissao: "horas", modelo: "falta-desfeita", dados: { missao: missaoEscrita(missao), pessoa: p.autonomo?.nome ?? "uma pessoa", motivo: texto }, missao: missao.id, chave: `falta-loja:${h.id}` }, transaction);
    return { id: p.id, status: p.situacao };
  });
}
