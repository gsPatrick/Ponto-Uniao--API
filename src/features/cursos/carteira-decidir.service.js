/** O lado da equipe: a fila das carteiras e a resposta. As rotas ficam com o painel. */
import { Op } from "sequelize";
import { nomeCurso } from "../missoes/missoes.constants.js";
import { Arquivo, Auditoria, Autonomo, Carteira, sequelize } from "../../models/index.js";
import { invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { ver as verArquivo } from "../arquivos/arquivos.service.js";
import { abrirAlerta, travarPessoa } from "../alertas/alertas.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { nomeNaEpoca } from "../conteudo/listas.service.js";
import { recusaDeAgora } from "../documentos/recusas.service.js";
import { carteiraValida, liberarDaCarteira } from "./carteira.service.js";

const ver = async (c, nome) => ({
  id: c.id, conta: c.contaId, nome, situacao: c.situacao, funcoes: c.funcoes.map((id) => ({ id, name: nomeCurso(id) })), aceitas: c.aceitas, recusa: c.recusa, recusaNome: c.recusa && await nomeNaEpoca("recusas", "itens", c.recusa, c.conteudoVersao), motivo: c.motivo,
  enviadaEm: c.enviadaEm, ate: c.ate, decididaEm: c.decididaEm, arquivo: c.arquivo ? verArquivo(c.arquivo) : null,
});
/** As que vencem antes vêm primeiro; nas respondidas, a mais nova. */
export async function listarCarteiras({ situacao = "analise", conta, busca = "", limite, cursor }) {
  const { rows, count } = await Carteira.findAndCountAll({ where: { ...(situacao !== "todas" && { situacao: situacao === "respondidas" ? ["aceita", "recusada"] : situacao }), ...(conta && { contaId: conta }), [Op.and]: palavras(busca).map((p) => sequelize.literal(`EXISTS (SELECT 1 FROM autonomos n WHERE n.conta_id = "Carteira"."conta_id" AND ${semAcentoSql("n.nome")} LIKE ${sequelize.escape(contem(p))})`)) }, include: { model: Arquivo, as: "arquivo" }, order: ["analise", "todas"].includes(situacao) ? [["enviadaEm", "ASC"], ["id", "ASC"]] : [["decididaEm", "DESC"], ["id", "ASC"]], limit: limite, offset: cursor });
  const nomes = new Map((await Autonomo.findAll({ where: { contaId: rows.map((c) => c.contaId) }, attributes: ["contaId", "nome"] })).map((a) => [a.contaId, a.nome]));
  return emPartes(await Promise.all(rows.map((c) => ver(c, nomes.get(c.contaId) ?? ""))), count, { limite, cursor });
}
async function aceitar(equipe, c, funcoes, motivo, transaction) {
  const aceitas = [...new Set(funcoes ?? c.funcoes)];
  if (!aceitas.length || !aceitas.every((f) => c.funcoes.includes(f))) throw invalido("funcao", "Escolha entre as funções que a pessoa pediu.", { campo: "funcoes" });
  await c.update({ situacao: "aceita", aceitas, recusa: "", motivo, decididaEm: agora(), decididaPor: equipe.id }, { transaction });
  await liberarDaCarteira(c, transaction);
  await avisar({ conta: c.contaId, modelo: aceitas.length > 1 ? "carteira-aceita-varias" : "carteira-aceita", dados: { funcoes: aceitas.map(nomeCurso).join(", ") }, chave: `carteira-aceita:${c.id}` }, transaction);
}
/** Erro de envio: a aceita antes volta a valer, com as funções e a data dela. Suspeita: não volta, e abre um alerta com a `nota`. */
async function recusar(equipe, c, { recusa, escrito, nota }, ip, transaction) {
  if (!recusa) throw invalido("recusa", "Escolha o motivo da recusa.", { campo: "recusa" });
  const suspeita = !recusa.devolve, motivo = suspeita ? recusa.texto : [recusa.texto, escrito].filter(Boolean).join(" ");
  await c.update({ situacao: "recusada", aceitas: [], recusa: recusa.id, conteudoVersao: recusa.versao, motivo, decididaEm: agora(), decididaPor: equipe.id }, { transaction });
  if (suspeita) await abrirAlerta(equipe, { contaId: c.contaId, origem: "carteira", alvo: c.id, recusa: recusa.id, nota }, ip, transaction);
  const voltou = !suspeita && await liberarDaCarteira(await carteiraValida(c.contaId, transaction), transaction);
  await avisar({ conta: c.contaId, modelo: `carteira-${suspeita ? "suporte" : voltou ? "voltou" : "recusada"}`, chave: `carteira:${c.id}` }, transaction);
  return voltou;
}
/**
 * decisao: "aceitar" (com `funcoes`, se nem todas foram comprovadas) ou "recusar" (com `recusa`, um id da lista `recusas` do painel).
 * `motivo` é um complemento que a pessoa lê, no aceite em parte e no erro de envio. `nota` é só da equipe. O curso feito libera a função em qualquer caso.
 */
export const decidirCarteira = (equipe, id, { decisao, funcoes, recusa, motivo = "", nota }, ip) => sequelize.transaction(async (transaction) => {
  const contaId = (await Carteira.findByPk(id, { attributes: ["contaId"], transaction }))?.contaId;
  if (!contaId) throw naoExiste("Não encontramos esta carteira.");
  await travarPessoa(contaId, transaction);
  const c = await Carteira.findByPk(id, { lock: true, transaction }), escrito = motivo.trim();
  if (c.situacao !== "analise") throw naoPermitido("ja-decidido", "Esta carteira já foi respondida.");
  let voltou = false;
  if (decisao === "aceitar") await aceitar(equipe, c, funcoes, escrito, transaction);
  else voltou = await recusar(equipe, c, { recusa: await recusaDeAgora(recusa, transaction), escrito, nota }, ip, transaction);
  await Auditoria.create({ contaId: equipe.id, acao: `carteira.${decisao}`, alvo: contaId, detalhe: { carteira: id, aceitas: c.aceitas, motivo: c.motivo, recusa: c.recusa, voltou }, ip, em: agora() }, { transaction });
  return ver(c, "");
});
/** O alerta foi limpo e a carteira era boa. Se a pessoa já mandou outra, é a nova que vale responder. */
export async function aceitarRecusada(equipe, { alvo, contaId }, { funcoes }, ip, transaction) {
  const c = await Carteira.findOne({ where: { contaId }, order: [["enviadaEm", "DESC"]], lock: true, transaction });
  if (c?.id !== alvo) throw naoPermitido("tem-mais-nova", "A pessoa já enviou outra carteira. Libere a conta sem aceitar esta e responda a nova em Documentos.");
  await aceitar(equipe, c, funcoes, "", transaction);
  await Auditoria.create({ contaId: equipe.id, acao: "carteira.aceitar", alvo: contaId, detalhe: { carteira: c.id, aceitas: c.aceitas, motivo: "", depoisDoAlerta: true }, ip, em: agora() }, { transaction });
}
/** O alerta foi limpo sem aceitar o arquivo: ele fica recusado, sem suspeita, e a carteira aceita antes volta a valer. */
export async function soltarRecusada(equipe, { alvo, contaId }, _, ip, transaction) {
  await Carteira.update({ recusa: "", motivo: "Este arquivo não foi aceito. Se quiser, envie outro." }, { where: { id: alvo, situacao: "recusada" }, transaction });
  await liberarDaCarteira(await carteiraValida(contaId, transaction), transaction);
}
