/** Salvar no painel é uma versão só, mesmo mudando várias regras. Nada do que já existe é tocado. */
import { QueryTypes } from "sequelize";
import { EDITAVEL } from "../../config/conteudo/index.js";
import { regrasDe, temVersao } from "../../config/regras-versoes.js";
import { Auditoria, Conteudo, RegraVersao, sequelize } from "../../models/index.js";
import { carregarRegras } from "../../models/RegraVersao.js";
import { conflito, invalido, naoPermitido } from "../../utils/app-error.js";
import { diferencas } from "../../utils/regras-diferencas.js";
import { agora } from "../../utils/relogio.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { atualizar } from "../conteudo/conteudo-atual.service.js";
import { erroEntreRegras } from "../equipe-apoio/equipe-regras.constants.js";
import { mudancaTela } from "./regras-historico.service.js";
import { regrasAgora } from "./regras-ler.service.js";
import { VALE } from "./regras.constants.js";
import { textosACorrigir } from "./regras-textos.service.js";

const TRAVA = 726402; // uma publicação por vez, em todas as cópias da API

async function conferir(antes, novos, transaction) {
  const erro = erroEntreRegras(novos);
  if (erro) throw invalido("dado-invalido", erro.texto, { campo: erro.campo });
  // Missão antiga aponta para a função pelo id: dá para desligar, e não para tirar.
  const some = antes.FUNCOES.find((f) => !novos.FUNCOES.some((x) => x.id === f.id));
  if (some) throw invalido("dado-invalido", "Não dá para tirar uma função que já existe. Desligue com ativa: false.", { campo: "FUNCOES" });
  const cursos = (await Conteudo.findByPk("cursos", { transaction }))?.valor ?? EDITAVEL.cursos;
  const semCurso = novos.FUNCOES.find((f) => f.curso && !cursos.some((c) => c.id === f.id));
  if (semCurso) throw invalido("sem-curso", `Crie antes o curso "${semCurso.id}". Sem ele, ninguém consegue reservar ${semCurso.nome}.`, { campo: "valor" });
}
const juntar = (atual, valores) => ({ ...atual, ...valores, ...(valores.RECEBER && { RECEBER: { ...atual.RECEBER, ...valores.RECEBER } }) });
const pedeSenha = (mudancas) => mudancas.some((m) => m.regra === "RECEBER");
const resposta = async (v, mudancas) => ({ versao: v.versao, em: v.em, mudancas: mudancas.map(mudancaTela), textosACorrigir: await textosACorrigir(mudancas) });

/**
 * `base`: a versão que a pessoa abriu. Outra foi salva no meio: 409, com o que mudou desde então.
 * Trocar os dados para receber pede a senha: quem troca a chave desvia o dinheiro.
 */
export async function publicarRegras(equipe, { base, valores, motivo, senha }, ip = "") {
  const antes = (await regrasAgora()).valores;
  const conferida = pedeSenha(diferencas(antes, juntar(antes, valores)));
  if (conferida) {
    if (!senha) throw naoPermitido("pede-senha", "Para trocar os dados para receber, digite a sua senha.", { campo: "senha" });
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
    if (pedeSenha(mudancas) && !conferida) throw naoPermitido("pede-senha", "Para trocar os dados para receber, digite a sua senha.", { campo: "senha" });
    await conferir(atual.valores, novos, transaction);
    const v = await RegraVersao.create({ versao: atual.versao + 1, valores: novos, mudancas, por: equipe.id, porNome: equipe.email, motivo, ip, em: agora() }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "regras.publicar", alvo: String(v.versao), detalhe: { motivo, mudancas: mudancas.map(mudancaTela) }, ip, em: agora() }, { transaction });
    return { v, mudancas };
  });
  await atualizar();
  return resposta(feita.v, feita.mudancas);
}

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
  return { versao: atual.versao, mudancas: mudancas.map((m) => ({ ...mudancaTela(m), quando: VALE[mudancaTela(m).vale] })), mudouNoMeio, textosACorrigir: await textosACorrigir(mudancas), pedeSenha: pedeSenha(mudancas), continuam };
}
