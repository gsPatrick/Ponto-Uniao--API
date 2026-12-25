/** Trocar um conteúdo cria uma versão nova. Nada do que já existe é tocado: voltar atrás também é publicar. */
import { QueryTypes } from "sequelize";
import { PEDEM_SENHA } from "../../config/conteudo/campos.js";
import { regra, VERSAO_LEGAL } from "../../config/regras.js";
import { Auditoria, ConteudoVersao, sequelize } from "../../models/index.js";
import { conflito, invalido, naoPermitido } from "../../utils/app-error.js";
import { diferencasDeConteudo } from "../../utils/conteudo-diferencas.js";
import { agora } from "../../utils/relogio.js";
import { avisosDosDocumentos } from "../documentos/exigencia-avisos.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { atualizar } from "./conteudo-atual.service.js";
import { comOsDeAgora, conferirConteudo, conferirEntreChaves } from "./conteudos-conferir.service.js";
import { conteudoAgora, trocaExata } from "./conteudos-ler.service.js";

/** Uma publicação por vez, em todas as cópias da API. Curso e regra se conferem um no outro: a troca de curso espera também a das regras (726402). */
const TRAVA = 726403, TRAVA_DAS_REGRAS = 726402;
const travar = (n, transaction) => sequelize.query("SELECT pg_advisory_xact_lock(:n)", { replacements: { n }, transaction });
const doNovoAceite = (chave, mudancas) => chave === "legal" || (chave === "empresa" && regra.TROCA_EMPRESA_PEDE_ACEITE && mudancas.some((m) => ["razao", "cnpj"].includes(m.campo)));
/** O que a pessoa precisa saber antes de salvar. */
const avisosDe = (chave, mudancas, antes, depois) => (chave === "documentos" ? avisosDosDocumentos(antes, depois) : doNovoAceite(chave, mudancas) ? ["Autônomos e empresas vão precisar aceitar os termos de novo."] : []);

/**
 * `base`: a versão que a pessoa abriu. Outra foi salva no meio: 409, com o que mudou desde então.
 * Contatos, empresa, encarregado e remetente pedem a senha.
 */
export async function publicarConteudo(equipe, chave, { base, valor, motivo, senha }, ip = "") {
  const pedido = await conferirConteudo(chave, valor);
  if (PEDEM_SENHA.includes(chave) && diferencasDeConteudo((await conteudoAgora(chave)).valor, pedido).length) {
    if (!senha) throw naoPermitido("pede-senha", "Para trocar estes dados, digite a sua senha.", { campo: "senha" });
    await exigirSenha(equipe, senha);
  }
  const feita = await sequelize.transaction(async (transaction) => {
    if (chave === "cursos") await travar(TRAVA_DAS_REGRAS, transaction);
    await travar(TRAVA, transaction);
    const atual = await conteudoAgora(chave, transaction), novo = await conferirConteudo(chave, valor, transaction);
    const mudancas = diferencasDeConteudo(atual.valor, novo);
    if (base !== atual.versao) {
      const deBase = await ConteudoVersao.findOne({ where: { chave, versao: base }, transaction });
      if (!deBase) throw invalido("dado-invalido", "Esta versão não existe.", { campo: "base" });
      // Tudo já está como a pessoa pediu: a resposta se perdeu no caminho, ou outra pessoa salvou o mesmo.
      if (mudancas.length) throw conflito("conteudo-mudou", "Outra pessoa trocou este conteúdo enquanto você editava. Veja o que mudou e salve de novo.", { versao: atual.versao, mudancas: diferencasDeConteudo(deBase.valor, atual.valor) });
      return { versao: atual.versao, em: atual.em, valor: atual.valor, mudancas: [] };
    }
    if (!mudancas.length) throw naoPermitido("nada-mudou", "Nada mudou.");
    await conferirEntreChaves(chave, novo, transaction);
    const [{ ultima }] = await sequelize.query("SELECT max(versao) AS ultima FROM conteudos_versoes", { type: QueryTypes.SELECT, transaction });
    const v = await ConteudoVersao.create({ versao: ultima + 1, chave, valor: novo, mudancas, inicial: false, por: equipe.id, porNome: equipe.email, motivo, ip, em: agora() }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "conteudo.trocar", alvo: chave, detalhe: { motivo, versao: v.versao, mudancas: mudancas.map((m) => m.campo) }, ip, em: agora() }, { transaction });
    return { versao: v.versao, em: v.em, valor: novo, mudancas, antes: atual.valor };
  });
  await atualizar();
  const { antes = feita.valor, ...resposta } = feita;
  return { chave, ...resposta, avisos: avisosDe(chave, feita.mudancas, antes, feita.valor) };
}
/** Volta ao valor de uma versão antiga. Sem `versao`, ao último valor inicial. */
export async function voltarConteudo(equipe, chave, { versao, base, motivo, senha }, ip) {
  // Quem aceitou a versão nova voltaria a dever o aceite da antiga.
  if (chave === "legal") throw naoPermitido("versao-legal", "Termos publicados não voltam atrás. Publique uma versão nova com o texto certo.");
  const alvo = versao ?? (await ConteudoVersao.max("versao", { where: { chave, inicial: true } }));
  const valor = comOsDeAgora(chave, (await trocaExata(chave, alvo)).valor, (await conteudoAgora(chave)).valor);
  return publicarConteudo(equipe, chave, { base, valor, motivo, senha }, ip);
}
/** Mostra o que mudaria, com as mesmas conferências de salvar. Não grava nada. */
export async function previaDeConteudo(chave, { base, valor }) {
  const novo = await conferirConteudo(chave, valor), atual = await conteudoAgora(chave), mudancas = diferencasDeConteudo(atual.valor, novo);
  await sequelize.transaction((t) => conferirEntreChaves(chave, novo, t));
  const mudouNoMeio = base !== undefined && base !== atual.versao ? diferencasDeConteudo((await trocaExata(chave, base)).valor, atual.valor) : [];
  return { chave, versao: atual.versao, mudancas, mudouNoMeio, avisos: avisosDe(chave, mudancas, atual.valor, novo), pedeSenha: mudancas.length > 0 && PEDEM_SENHA.includes(chave), ...(chave === "legal" && { versaoLegal: VERSAO_LEGAL }) };
}
