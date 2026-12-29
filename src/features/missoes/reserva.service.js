import { Op, QueryTypes } from "sequelize";
import { regrasDe } from "../../config/regras-versoes.js";
import { contar } from "../../middlewares/limite.js";
import { Autonomo, Conta, Historico, Participacao, Relacao, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido, semSessao } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { diaMes } from "../../utils/calendario.js";
import { diaEHora } from "../avisos/avisos-prontos.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { comMissao, dentro, FORA, exigir, mudar } from "../participacao/participacao.service.js";
import { suspensaoAtiva } from "../suspensao/suspensao.service.js";
import { turmaNoHorario } from "../turmas/turmas.service.js";
import { horarioOcupado } from "./horario-ocupado.service.js";
import { carregarRegras, daFuncao, regrasAgora } from "../regras/regras.service.js";
import { emAnalise, recusaPorAnalise } from "./em-analise.service.js";
import { abreEm, foraDaJanela } from "./janela.service.js";
import { regrasDaReserva } from "../participacao/regras-da-reserva.service.js";
import { verMissao } from "./lista-autonomo.service.js";
import { agir, avisarLoja, daqui, emHoras, faltam, momento } from "./minha-parte.service.js";
import { RESERVAS_POR_MINUTO, nomeCurso } from "./missoes.constants.js";
import { fichaDe, oQueFalta } from "./requisitos.service.js";
import { seguidasNaUnidade, textoSeguidas } from "./seguidas-unidade.service.js";
import { pedirCamiseta } from "../camiseta/camiseta-avisos.service.js";
import { avisarQueAbriu } from "./vaga-aberta.service.js";

const H = 60;
/** Para quem foi bloqueado, a missão não existe: ele nunca fica sabendo do bloqueio. */
export const bloqueado = async (contaId, empresaId, transaction) => !!(await Relacao.count({ where: { contaId, empresaId, tipo: "bloqueado" }, transaction }));

function textoDoQueFalta(falta, m) {
  if (falta.cursos.length) return `Para reservar, faça ${falta.cursos.length === 1 ? "o curso" : "os cursos"}: ${falta.cursos.map(nomeCurso).join(", ")}.`;
  if (falta.conquista) return "Esta missão pede uma conquista que você ainda não tem.";
  return `Esta missão pede nota ${m.exige.rating.toLocaleString("pt-BR")} ou mais.`;
}
const LOTADA = () => conflito("lotada", "O último lugar acabou de ser ocupado.");
/**
 * Antes de entrar na fila da missão: quando centenas querem a mesma, quem já perdeu sabe na hora, sem travar nada. Só recusa; quem dá o lugar é `podeReservar`, com a trava.
 * Se há outro motivo para dizer não (bloqueio, cancelada, já é dela, já começou, loja parada), devolve false, e a resposta certa vem de lá.
 */
async function jaLotou(id, contaId) {
  const [l] = await sequelize.query(`SELECT 1 FROM missoes m JOIN empresas e ON e.id = m.empresa_id WHERE m.id = :id AND m.cancelada_em IS NULL AND m.inicio_em > :agora AND e.situacao <> 'desativada'
    AND (SELECT count(*) FROM participacoes p WHERE p.missao_id = m.id AND p.situacao NOT IN (:fora)) >= m.vagas
    AND NOT EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = m.id AND p.conta_id = :conta AND p.situacao NOT IN (:fora))
    AND NOT EXISTS (SELECT 1 FROM relacoes r WHERE r.conta_id = :conta AND r.empresa_id = m.empresa_id AND r.tipo = 'bloqueado')`, { replacements: { id, conta: contaId, agora: agora(), fora: FORA }, type: QueryTypes.SELECT });
  return !!l;
}
async function podeReservar(m, conta, valores, transaction) {
  if (await bloqueado(conta.id, m.empresaId, transaction)) throw naoExiste("Não encontramos esta missão.");
  if (m.canceladaEm) throw naoPermitido("cancelada", "A loja cancelou esta missão.");
  if (dentro(m).some((p) => p.contaId === conta.id)) throw conflito("ja-reservada", "Você já reservou esta missão.");
  if (faltam(m) <= 0) throw naoPermitido("ja-comecou", "Esta missão já começou. Veja outras missões abertas.");
  if (m.empresa.situacao === "desativada") throw naoPermitido("empresa-parada", "Esta loja não está recebendo reservas agora.");
  if (foraDaJanela(m)) throw naoPermitido("fora-da-janela", `Esta missão abre para reservar em ${diaMes(abreEm(m))}.`, { abre: abreEm(m) });
  if (dentro(m).length >= m.vagas) throw LOTADA();
  const pausa = await suspensaoAtiva(conta.id, transaction);
  if (pausa) throw naoPermitido("suspensa", `Suas reservas estão suspensas até ${diaEHora(pausa.fimEm)}.`, { ate: pausa.ate, fim: pausa.fimEm.toISOString() });
  if (valores.CAMISETA_LIGADA && valores.CAMISETA_OBRIGATORIA && valores.CAMISETA_NA_RESERVA && !(await Autonomo.count({ where: { contaId: conta.id, camisetaEm: { [Op.ne]: null } }, transaction })))
    throw naoPermitido("sem-camiseta", "Para reservar, você precisa da camiseta. Peça a sua ou envie uma foto da que você já tem, em Camiseta.");
  const { pronto, ...falta } = oQueFalta(m, await fichaDe(conta.id, transaction));
  const analise = await emAnalise(conta.id, falta, transaction);
  if (analise) throw recusaPorAnalise(analise);
  if (!pronto) throw naoPermitido("requisitos", textoDoQueFalta(falta, m), { falta });
  const outra = await horarioOcupado(conta.id, m, transaction);
  if (outra) throw naoPermitido("horario-ocupado", `Você já tem uma missão neste horário: ${outra.text}.`, { choque: outra });
  const turma = await turmaNoHorario(conta.id, m, transaction);
  if (turma) throw naoPermitido("horario-de-turma", `Você tem uma turma neste horário: ${turma.text}. Para reservar, cancele a inscrição.`, { choqueTurma: turma });
  const seguidas = await seguidasNaUnidade(conta.id, m, valores, transaction);
  if (seguidas) throw naoPermitido("seguidas", textoSeguidas(seguidas), seguidas);
}
/** A regra mudou depois que a tela abriu, e mexe em um prazo ou em uma suspensão: a pessoa vê os novos antes de aceitar. */
async function conferirRegra(m, vista, versao, valores, transaction) {
  if (!vista || vista >= versao) return;
  await carregarRegras([vista], transaction);
  const [antes, depois] = [regrasDe(vista, m.funcao), valores].map((v) => regrasDaReserva(v));
  if (JSON.stringify(antes) !== JSON.stringify(depois)) throw conflito("regra-mudou", "As regras da reserva mudaram. Veja os novos prazos e reserve de novo.", { bookRules: { ruleVersion: versao, ...depois } });
}
export async function reservar({ conta, autonomo }, id, { ruleVersion } = {}) {
  await contar(`reserva:${conta.id}`, RESERVAS_POR_MINUTO, 60);
  if (await jaLotou(id, conta.id)) throw LOTADA();
  return comMissao(id, async (m, transaction) => {
    // Trava também a pessoa: duas missões no mesmo horário, ou a quarta seguida na mesma loja, tocadas juntas, entram em fila. Sempre a missão primeiro.
    const pessoa = await Autonomo.findByPk(conta.id, { lock: true, transaction });
    // A conta pode ter sido excluída ou desativada enquanto este pedido esperava na fila.
    if (!(await Conta.count({ where: { id: conta.id, situacao: "ativa", excluidaEm: null, exclusaoPedidaEm: null }, transaction }))) throw semSessao();
    // A reserva nasce com a regra de agora e fica com ela até o fim.
    const regra = await regrasAgora(transaction), valores = daFuncao(regra.valores, m.funcao);
    await podeReservar(m, conta, valores, transaction);
    await conferirRegra(m, ruleVersion, regra.versao, valores, transaction);
    const situacao = faltam(m) < valores.CONFIRMA_DE_H * H ? "confirmada" : "reservada";
    const p = await Participacao.create({ missaoId: m.id, contaId: conta.id, situacao, regraVersao: regra.versao }, { transaction });
    await p.reload({ transaction }); // traz os padrões do banco
    await Historico.create({ participacaoId: p.id, de: null, para: situacao, por: conta.id, acao: "reservou", detalhe: {}, em: agora() }, { transaction });
    await pedirCamiseta(m, pessoa, valores, transaction);
    p.autonomo = autonomo;
    m.participacoes.push(p);
    return verMissao(m, autonomo);
  });
}
export const cancelar = (quem, id) => agir(quem, id, async (m, p, transaction) => {
  exigir(p, ["reservada", "confirmada"], "Agora não dá mais para cancelar.");
  const { CANCELA_ATE_H } = regrasDe(p.regraVersao, m.funcao);
  const falta = faltam(m);
  if (falta < CANCELA_ATE_H * H) throw naoPermitido("prazo", `${falta > 0 ? `Faltam menos de ${emHoras(CANCELA_ATE_H)}` : "A missão já começou"}, então não dá mais para cancelar por aqui. Se algo aconteceu, avise a loja.`);
  const lotada = dentro(m).length >= m.vagas;
  await mudar(p, { situacao: "saiu" }, { por: quem.conta.id, acao: "cancelou" }, transaction);
  await avisarLoja(m, { modelo: "cancelou", dados: { pessoa: quem.autonomo.nome } }, transaction);
  if (lotada) await avisarQueAbriu(m, transaction, { menos: quem.conta.id });
  await mudou({ conta: quem.conta.id, missao: m.id }, transaction); // ela já saiu da missão, mas pode ter outro aparelho aberto
});
export const confirmarPresenca = (quem, id) => agir(quem, id, async (m, p, transaction) => {
  if (["confirmada", "presente"].includes(p.situacao)) return; // o celular repetiu, ou ela já entrou
  exigir(p, ["reservada"], "Esta missão não espera mais a sua confirmação.");
  const { CONFIRMA_DE_H, CONFIRMA_ATE_H } = regrasDe(p.regraVersao, m.funcao);
  const falta = faltam(m, quem.feito.em);
  if (falta > CONFIRMA_DE_H * H) throw naoPermitido("cedo", `Confirme sua presença a partir de ${momento(m, daqui(m.inicioEm, -CONFIRMA_DE_H * H))}.`);
  if (falta < CONFIRMA_ATE_H * H) throw naoPermitido("prazo", `O prazo para confirmar terminou ${emHoras(CONFIRMA_ATE_H)} antes do início.`);
  await mudar(p, { situacao: "confirmada" }, { por: quem.conta.id, acao: "confirmou", feito: quem.feito }, transaction);
});
