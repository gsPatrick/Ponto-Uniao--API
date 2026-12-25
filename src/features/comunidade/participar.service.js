/** Entrar, sair, publicar e comentar. */
import { contar } from "../../middlewares/limite.js";
import { Arquivo, Autonomo, ComunidadeItem, ComunidadePerfil, Conta, sequelize } from "../../models/index.js";
import { ler } from "../../providers/armazenamento/index.js";
import { invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { PAPEL_COMUNIDADE } from "../arquivos/arquivos.constants.js";
import { prepararEnvio, tirarDoDisco } from "../arquivos/arquivos.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { versaoDoConteudo } from "../conteudo/conteudos-ler.service.js";
import { PAPEL } from "../fotos/fotos.constants.js";
import { ajustes, exigirEscrita, exigirLeitura, exigirMissoes, meuPerfil, situacaoDe, sumiu } from "./situacao.service.js";
import { textoDaPessoa } from "./texto-da-pessoa.js";
import { acharPublicacao, minhaComunidade, perfilDe, publicacao } from "./ver.service.js";

const soQuem = ({ foto, pontos }) => ({ foto, pontos });
const DIA_S = 86400, RASCUNHO = `${PAPEL_COMUNIDADE}rascunho`;
/** Entra, volta ou muda o que mostra. Nada aparece sem a pessoa ligar. */
export async function salvarPerfil(conta, dados) {
  await sequelize.transaction(async (transaction) => {
    await Conta.findByPk(conta.id, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction }); // dois aparelhos entrando juntos
    const s = await situacaoDe(conta, transaction), { limites: l } = await ajustes(transaction), p = await meuPerfil(conta.id, transaction, true);
    if (s.pode !== "publicar") throw naoPermitido("comunidade-so-leitura", s.porque);
    if (p?.situacao === "parado") throw naoPermitido("comunidade-so-leitura", "Por enquanto, você só pode ler a Comunidade.");
    const valor = {
      nome: textoDaPessoa(dados.nome, { campo: "nome", max: l.nome, min: 2 }), lugar: textoDaPessoa(dados.lugar, { campo: "lugar", max: l.lugar }), apresentacao: textoDaPessoa(dados.apresentacao, { campo: "apresentacao", max: l.apresentacao }),
      mostra: dados.mostra, situacao: "ativo", motivo: "",
    };
    await (p ? p.update(valor, { transaction }) : ComunidadePerfil.create({ contaId: conta.id, ...valor, conteudoVersao: await versaoDoConteudo(transaction) }, { transaction }));
  });
  return minhaComunidade(conta);
}
/** Vale em qualquer situação, até com a Comunidade desligada. Esconde tudo; voltar mostra de novo. Quem foi parado continua parado. */
export async function sair(conta) {
  await ComunidadePerfil.update({ situacao: "fora" }, { where: { contaId: conta.id, situacao: "ativo" } });
  return minhaComunidade(conta);
}
/** O nome com que a tela de entrada começa: o apelido ou o primeiro nome, nunca o nome inteiro. */
export async function sugestaoDeNome(contaId) { const a = await Autonomo.findByPk(contaId, { attributes: ["nome", "apelido"] }); return a.apelido || a.nome.split(" ")[0]; }
/** O lugar da foto. Mandar outra troca a de antes: fica no máximo um rascunho por pessoa. */
export const prepararFoto = (conta) => sequelize.transaction(async (transaction) => {
  await exigirEscrita(conta, transaction);
  if (!(await ajustes(transaction)).comFoto) throw naoPermitido("comunidade-sem-foto", "As fotos estão desligadas no momento.");
  return prepararEnvio(conta.id, RASCUNHO, transaction);
});
export async function publicar(conta, { assunto, texto, foto }) {
  const c = await ajustes();
  await sequelize.transaction((t) => exigirEscrita(conta, t).then(() => exigirMissoes(conta.id, t)));
  const limpo = textoDaPessoa(texto, { campo: "texto", max: c.limites.publicacao, min: 1 });
  if (!c.assuntos.some((a) => a.id === assunto && a.ligado)) throw invalido("dado-invalido", "Escolha o assunto.", { campo: "assunto" });
  await contar(`comunidade:${conta.id}`, c.limites.publicacoesPorDia, DIA_S, "Você já publicou bastante hoje. Volte amanhã.");
  const id = await sequelize.transaction(async (transaction) => {
    await exigirEscrita(conta, transaction);
    const analise = c.publicacaoPassaAntes, item = await ComunidadeItem.create({ contaId: conta.id, assunto, texto: limpo, situacao: analise ? "analise" : "publicada", publicadoEm: analise ? null : agora(), conteudoVersao: await versaoDoConteudo(transaction) }, { transaction });
    if (foto) {
      if (!c.comFoto) throw naoPermitido("comunidade-sem-foto", "As fotos estão desligadas no momento.");
      const [n] = await Arquivo.update({ papel: PAPEL_COMUNIDADE + item.id }, { where: { id: foto, contaId: conta.id, papel: RASCUNHO, situacao: "pronto" }, transaction });
      if (!n) throw invalido("dado-invalido", "A foto não chegou. Escolha de novo.", { campo: "foto" });
      await item.update({ arquivoId: foto }, { transaction });
    }
    return item.id;
  });
  return publicacao(conta, id);
}
export async function comentar(conta, id, texto) {
  const c = await ajustes(), limpo = textoDaPessoa(texto, { campo: "texto", max: c.limites.comentario, min: 1 });
  const alvo = await acharPublicacao(conta.id, id);
  if (alvo.situacao !== "publicada") throw naoPermitido("comunidade-em-analise", "Dá para comentar depois que a publicação aparecer.");
  await contar(`comentarios:${conta.id}`, c.limites.comentariosPorDia, DIA_S, "Você já comentou bastante hoje. Volte amanhã.");
  return sequelize.transaction(async (transaction) => {
    const p = await exigirEscrita(conta, transaction);
    await ComunidadeItem.findByPk(id, { attributes: ["id"], lock: transaction.LOCK.KEY_SHARE, transaction });
    await acharPublicacao(conta.id, id, transaction); // apagada, ou bloqueio feito, enquanto a pessoa escrevia
    const analise = c.comentarioPassaAntes, item = await ComunidadeItem.create({ contaId: conta.id, paiId: id, texto: limpo, situacao: analise ? "analise" : "publicada", publicadoEm: analise ? null : agora(), conteudoVersao: await versaoDoConteudo(transaction) }, { transaction });
    // Um aviso por dia em cada publicação: conversa animada não vira chuva de avisos.
    if (!analise && alvo.conta_id !== conta.id) await avisar({ conta: alvo.conta_id, modelo: "comunidade-comentou", chave: `comunidade:${id}:${diaEm(agora())}` }, transaction);
    return { id: item.id, texto: limpo, em: item.criadoEm.toISOString(), autor: { id: p.id, nome: p.nome, ...soQuem(await perfilDe(conta, p.id)), eu: true }, pontos: 0, meuPonto: false, ...(analise && { situacao: "analise" }) };
  });
}
/** A pessoa apaga o que escreveu. A publicação leva os comentários e a foto. */
export async function apagar(conta, id) {
  const foto = await sequelize.transaction(async (transaction) => {
    const i = await ComunidadeItem.findOne({ where: { id, contaId: conta.id }, lock: true, transaction });
    if (!i) throw sumiu();
    await i.destroy({ transaction });
    if (i.arquivoId) await Arquivo.destroy({ where: { id: i.arquivoId }, transaction });
    return i.arquivoId;
  });
  if (foto) await tirarDoDisco([foto]);
}
export async function abrirFoto(conta, id) {
  await exigirLeitura(conta);
  return conteudoDe({ id: (await acharPublicacao(conta.id, id)).arquivo_id });
}
/** A foto do perfil, só de quem escolheu mostrar. */
export async function abrirRosto(conta, id) {
  if (!(await perfilDe(conta, id)).foto) throw naoExiste();
  const p = await ComunidadePerfil.findByPk(id, { attributes: ["contaId"] });
  return conteudoDe({ contaId: p.contaId, papel: PAPEL[128] });
}
export async function conteudoDe(where) {
  // Sem o valor, o Sequelize recusa a consulta, e a resposta seria 500.
  const a = Object.values(where).every(Boolean) && await Arquivo.findOne({ where: { ...where, situacao: "pronto" } });
  if (!a) throw naoExiste();
  return { mime: a.mime, conteudo: await ler(a.id) };
}
