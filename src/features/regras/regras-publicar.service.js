/** Salvar no painel é uma versão só, mesmo mudando várias regras. Nada do que já existe é tocado. */
import { ehPresencial } from "../../config/conteudo/cursos.js";
import { QueryTypes } from "sequelize";
import { POR_FUNCAO, regrasDe, temVersao } from "../../config/regras-versoes.js";
import { Auditoria, Conta, RegraVersao, sequelize } from "../../models/index.js";
import { carregarRegras } from "../../models/RegraVersao.js";
import { conflito, invalido, naoPermitido, proibido } from "../../utils/app-error.js";
import { pedeCursoSql } from "../../utils/regra-sql.js";
import { diferencas, ORDEM } from "../../utils/regras-diferencas.js";
import { agora } from "../../utils/relogio.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { recebeCerto } from "../../utils/pix.js";
import { faltaParaAtivar, travarGateway } from "../gateway/falta-para-ativar.service.js";
import { atualizar } from "../conteudo/conteudo-atual.service.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";
import { avisarDonos } from "../equipe-donos/equipe-donos.service.js";
import { avisosDasRegras, erroEntreRegras } from "../equipe-apoio/equipe-regras.constants.js";
import { guardarGanhas } from "../reputacao/guardar-ganhas.service.js";
import { mudancaTela } from "./regras-historico.service.js";
import { regrasAgora } from "./regras-ler.service.js";
import { SO_DONO, VALE } from "./regras.constants.js";
import { textosACorrigir } from "./regras-textos.service.js";

const TRAVA = 726402; // uma publicação por vez, em todas as cópias da API

/** O automático só liga com tudo pronto (17-modo-financeiro.md). As outras duas esperam o advogado e o contador. `transaction` é a de quem publica; na prévia, não há. */
async function aindaNaoLiberado(antes, novos, transaction) {
  if (novos.MODO_FINANCEIRO === "automatico" && (antes.MODO_FINANCEIRO !== "automatico" || (novos.FATURA_LIGADA && !antes.FATURA_LIGADA))) {
    if (transaction) await travarGateway(transaction);
    const falta = await faltaParaAtivar(novos, transaction);
    if (falta.length) throw naoPermitido("falta-para-ativar", `Para o modo automático, falta: ${falta.map((f) => f.texto).join(" ")}`, { campo: "MODO_FINANCEIRO", falta: falta.map((f) => f.texto), itens: falta });
  }
  if (novos.COBRANCA_TAXA === "desconto_trabalhador" && antes.COBRANCA_TAXA !== "desconto_trabalhador") throw naoPermitido("nao-liberado", "Descontar a taxa de quem trabalha ainda não está liberado.", { campo: "COBRANCA_TAXA" });
  if (novos.TARIFA_GATEWAY === "empresa" && antes.TARIFA_GATEWAY !== "empresa") throw naoPermitido("nao-liberado", "Passar a tarifa para a empresa ainda não está liberado.", { campo: "TARIFA_GATEWAY" });
}
/** Sem a tela de cursos, ninguém consegue cumprir o que a função ou a missão pede. */
async function conferirSemCursos({ FUNCOES }, transaction) {
  const pede = FUNCOES.find((f) => f.curso && f.ativa !== false);
  if (pede) throw invalido("curso-pedido", `${pede.nome} pede curso. Tire o curso da função antes de desligar os cursos.`, { campo: "CURSOS_LIGADOS" });
  const [{ n }] = await sequelize.query(`SELECT count(*)::int AS n FROM missoes m WHERE m.cancelada_em IS NULL AND m.inicio_em > :agora AND (jsonb_array_length(coalesce(m.exige->'trainings', '[]'::jsonb)) > 0 OR ${pedeCursoSql("m.regra_versao", "m.funcao")})`, { replacements: { agora: agora() }, type: QueryTypes.SELECT, transaction });
  if (n) throw invalido("curso-pedido", `Há ${n} ${n === 1 ? "missão aberta que pede" : "missões abertas que pedem"} curso. Espere ${n === 1 ? "ela passar" : "elas passarem"} para desligar.`, { campo: "CURSOS_LIGADOS" });
}
async function conferir(antes, novos, transaction) {
  await aindaNaoLiberado(antes, novos, transaction);
  const erro = erroEntreRegras(novos);
  if (erro) throw invalido("dado-invalido", erro.texto, { campo: erro.campo });
  if (!recebeCerto(novos.RECEBER)) throw invalido("chave-invalida", "Esta chave Pix não combina com o tipo escolhido. Confira e salve de novo.", { campo: "RECEBER" });
  // Missão antiga aponta para a função pelo id: dá para desligar, e não para tirar.
  const some = antes.FUNCOES.find((f) => !novos.FUNCOES.some((x) => x.id === f.id));
  if (some) throw invalido("dado-invalido", "Não dá para tirar uma função que já existe. Desligue: ela some das missões novas.", { campo: "FUNCOES" });
  const cursos = (await conteudoAgora("cursos", transaction)).valor;
  const semCurso = novos.FUNCOES.find((f) => f.curso && !cursos.some((c) => c.id === f.id));
  if (semCurso) throw invalido("sem-curso", `Crie antes o curso de ${semCurso.nome}, em Cursos. Sem ele, ninguém consegue reservar ${semCurso.nome}.`, { campo: "valor" });
  const naTurma = novos.FUNCOES.find((f) => f.curso && f.ativa !== false && ehPresencial(cursos.find((c) => c.id === f.id)));
  if (naTurma && antes.TURMAS_LIGADAS && !novos.TURMAS_LIGADAS) throw invalido("curso-presencial", `${naTurma.nome} pede treinamento presencial. Mude isso em Cursos antes de desligar as turmas.`, { campo: "TURMAS_LIGADAS" });
  if (antes.CURSOS_LIGADOS && !novos.CURSOS_LIGADOS) await conferirSemCursos(novos, transaction);
}
const juntar = (atual, valores) => ({ ...atual, ...valores, ...(valores.RECEBER && { RECEBER: { ...atual.RECEBER, ...valores.RECEBER } }) });
const doDono = (mudancas) => mudancas.find((m) => SO_DONO.includes(m.regra));
const pedeSenha = (mudancas) => mudancas.some((m) => m.regra === "RECEBER") || !!doDono(mudancas);
const faltaSenha = () => naoPermitido("pede-senha", "Para esta troca, digite a sua senha.", { campo: "senha" });
const resposta = async (v, mudancas) => ({ versao: v.versao, em: v.em, mudancas: mudancas.map(mudancaTela), textosACorrigir: await textosACorrigir(mudancas) });

/**
 * `base`: a versão que a pessoa abriu. Outra foi salva no meio: 409, com o que mudou desde então.
 * Trocar os dados para receber pede a senha: quem troca a chave desvia o dinheiro.
 */
export async function publicarRegras(equipe, { base, valores, motivo, senha }, ip = "") {
  const antes = (await regrasAgora()).valores;
  const conferida = pedeSenha(diferencas(antes, juntar(antes, valores)));
  if (conferida) {
    if (!senha) throw faltaSenha();
    await exigirSenha(equipe, senha);
  }
  const feita = await sequelize.transaction(async (transaction) => {
    await sequelize.query("SELECT pg_advisory_xact_lock(:trava)", { replacements: { trava: TRAVA }, transaction });
    const atual = await regrasAgora(transaction);
    const novos = juntar(atual.valores, valores), mudancas = diferencas(atual.valores, novos);
    if (base !== undefined && base !== atual.versao) {
      if (base > atual.versao) throw invalido("dado-invalido", "Esta versão das regras não existe.", { campo: "base" });
      await carregarRegras([base], transaction);
      // Tudo já está como a pessoa pediu: a resposta se perdeu no caminho, ou outra pessoa salvou o mesmo.
      if (mudancas.length) throw conflito("regra-mudou", "Outra pessoa trocou as regras enquanto você editava. Veja o que mudou e salve de novo.", { versao: atual.versao, mudancas: diferencas(regrasDe(base), atual.valores).map(mudancaTela) });
      return { v: await RegraVersao.findByPk(atual.versao, { transaction }), mudancas: [] };
    }
    if (!mudancas.length) throw naoPermitido("nada-mudou", "Nenhuma regra mudou.");
    if (pedeSenha(mudancas) && !conferida) throw faltaSenha();
    // Lido de novo, dentro da transação: quem deixou de ser dono agora há pouco já não troca.
    const trancada = doDono(mudancas);
    if (trancada && !(await Conta.count({ where: { id: equipe.id, donoEquipe: true, situacao: "ativa" }, transaction }))) throw proibido("Só o dono pode trocar esta regra.", "so-o-dono", { campo: trancada.regra });
    await conferir(atual.valores, novos, transaction);
    const v = await RegraVersao.create({ versao: atual.versao + 1, valores: novos, mudancas, por: equipe.id, porNome: equipe.email, motivo, ip, em: agora() }, { transaction });
    await guardarGanhas(atual.valores, novos, v.versao, transaction);
    await Auditoria.create({ contaId: equipe.id, acao: "regras.publicar", alvo: String(v.versao), detalhe: { motivo, mudancas: mudancas.map(mudancaTela) }, ip, em: agora() }, { transaction });
    return { v, mudancas };
  });
  await atualizar();
  const modo = feita.mudancas.find((m) => m.regra === "MODO_FINANCEIRO");
  if (modo) await avisarDonos(modo.depois === "automatico" ? "O modo automático foi ligado" : "O modo manual voltou", `Vale para recargas e missões novas. O que já estava aberto termina como começou. Quem mudou: ${equipe.email}. Motivo: ${motivo}`);
  return resposta(feita.v, feita.mudancas);
}

/** Em que funções a troca aparece: na regra geral, todas as que não têm exceção; na função, só ela. */
const funcoesQueMudam = ({ regra, item }, { FUNCOES }) =>
  (regra === "FUNCOES" ? (item === ORDEM ? [] : [item]) : POR_FUNCAO.includes(regra) ? FUNCOES.filter((f) => f.regras?.[regra] === undefined).map((f) => f.id) : null);
/** Quantos registros abertos continuam na regra deles. */
const CONTINUAM = `SELECT (SELECT count(*) FROM missoes WHERE cancelada_em IS NULL AND fim_em > :agora) AS missoes,
  (SELECT count(*) FROM participacoes WHERE situacao IN ('reservada','confirmada')) AS reservas, (SELECT count(*) FROM ganhos WHERE repasse_id IS NULL) AS ganhos,
  (SELECT count(*) FROM repasses WHERE tipo = 'antecipado' AND situacao = 'enviando') AS antecipacoes, (SELECT count(*) FROM cobrancas WHERE situacao = 'aberta' AND fatura_id IS NULL) AS recargas`;
/** Mostra o que mudaria, com as mesmas conferências de salvar. Não grava nada. */
export async function previaDeRegras({ base, valores }) {
  const atual = await regrasAgora(), novos = juntar(atual.valores, valores), mudancas = diferencas(atual.valores, novos);
  await conferir(atual.valores, novos);
  const [continuam] = await sequelize.query(CONTINUAM, { replacements: { agora: agora() }, type: QueryTypes.SELECT });
  if (base !== undefined && !temVersao(base)) await carregarRegras([base]);
  const mudouNoMeio = base !== undefined && base < atual.versao ? diferencas(regrasDe(base), atual.valores).map(mudancaTela) : [];
  return { versao: atual.versao, mudancas: mudancas.map((m) => ({ ...mudancaTela(m), quando: VALE[mudancaTela(m).vale], funcoes: funcoesQueMudam(m, novos) })), mudouNoMeio, avisos: avisosDasRegras(atual.valores, novos), textosACorrigir: await textosACorrigir(mudancas), pedeSenha: pedeSenha(mudancas), continuam };
}
