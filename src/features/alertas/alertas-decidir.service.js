/** O lado da equipe: a lista dos alertas e a resposta. As rotas ficam com o painel. */
import { Op } from "sequelize";
import { Alerta, Auditoria, Autonomo, Empresa, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { avisar, mudou } from "../avisos/avisar.service.js";
import { aceitarRecusada, soltarRecusada } from "../cursos/carteira-decidir.service.js";
import { aceitarDocumento, soltarDocumento } from "../equipe-apoio/documento-alerta.service.js";
import { procuradorParado } from "../documentos/procuracao.service.js";
import { nomeNaEpoca } from "../conteudo/listas.service.js";
import { conferirNota, contaEmVerificacao, empresaEmVerificacao, travarPessoa } from "./alertas.service.js";

/**
 * O que cada origem faz quando o alerta é limpo. Todas recebem (equipe, alerta, { funcoes }, ip, transaction).
 *   aceitar   o arquivo era bom: passa a valer
 *   soltar    sem suspeita, mas também não foi aceito: o que valia antes volta
 */
export const ORIGENS = { carteira: { aceitar: aceitarRecusada, soltar: soltarRecusada }, documento: { aceitar: aceitarDocumento, soltar: soltarDocumento } };

/** `docNome` e `recusaNome`: como estavam escritos quando o alerta foi aberto. */
export const verAlerta = async (a, nome = "") => ({
  id: a.id, area: a.empresaId ? "empresa" : "autonomo", conta: a.contaId, empresa: a.empresaId, nome, origem: a.origem, alvo: a.alvo, doc: a.doc, docNome: a.doc && await nomeNaEpoca("documentos", a.empresaId ? "empresa" : "autonomo", a.doc, a.conteudoVersao), recusa: a.recusa, recusaNome: await nomeNaEpoca("recusas", "itens", a.recusa, a.conteudoVersao), nota: a.nota, situacao: a.situacao, trava: a.trava, regraVersao: a.regraVersao,
  abertoPor: a.abertoPor, abertoEm: a.abertoEm, decididoPor: a.decididoPor, decididoEm: a.decididoEm, decisaoNota: a.decisaoNota,
});
/** Do mais antigo ao mais novo enquanto esperam; depois, o mais novo primeiro. `conta` mostra os de uma pessoa ou de uma empresa. */
export async function listarAlertas({ situacao, conta, limite = 20, cursor = 0 }) {
  const where = { ...(situacao && { situacao }), ...(conta && { [Op.or]: [{ contaId: conta }, { empresaId: conta }] }) };
  const { rows, count } = await Alerta.findAndCountAll({ where, order: [["abertoEm", situacao === "aberto" ? "ASC" : "DESC"], ["id", "ASC"]], limit: limite, offset: cursor });
  const [pessoas, empresas] = await Promise.all([Autonomo.findAll({ where: { contaId: rows.map((a) => a.contaId) }, attributes: ["contaId", "nome"] }), Empresa.findAll({ where: { id: rows.map((a) => a.empresaId).filter(Boolean) }, attributes: ["id", "nome"] })]);
  const nomes = new Map([...pessoas.map((a) => [a.contaId, a.nome]), ...empresas.map((e) => [e.id, e.nome])]);
  return emPartes(await Promise.all(rows.map((a) => verAlerta(a, nomes.get(a.empresaId ?? a.contaId)))), count, { limite, cursor });
}
/** Limpar a verificação não tira o bloqueio nem aprova a procuração: só promete publicar a quem pode. */
const avisoDeFim = async ({ contaId, empresaId }, transaction) => {
  if (!empresaId) return { conta: contaId, modelo: "conta-verificada" };
  const e = await Empresa.findByPk(empresaId, { attributes: ["situacao", "encerramentoPedidoEm"], transaction });
  return { empresa: empresaId, modelo: e.situacao === "ativa" && !e.encerramentoPedidoEm && !(await procuradorParado(empresaId, transaction)) ? "empresa-verificada" : "empresa-conferida" };
};
/**
 * decisao: "confirmar" mantém a trava. "limpar" solta na hora, também o que já estava confirmado; com `aceitar: true`, aceita o arquivo no mesmo passo
 * (`funcoes`: só estas, na carteira). Suspender ou desativar a conta continua sendo outra decisão.
 */
export const decidirAlerta = (equipe, id, { decisao, nota, aceitar = false, funcoes }, ip) => sequelize.transaction(async (transaction) => {
  const contaId = (await Alerta.findByPk(id, { attributes: ["contaId"], transaction }))?.contaId;
  if (!contaId) throw naoExiste("Não encontramos este alerta.");
  await travarPessoa(contaId, transaction);
  const a = await Alerta.findByPk(id, { lock: true, transaction }), limpar = decisao === "limpar";
  if (a.situacao === "limpo" || (!limpar && a.situacao === "confirmado")) throw naoPermitido("ja-decidido", "Esta verificação já foi respondida.");
  const presa = () => (a.empresaId ? empresaEmVerificacao(a.empresaId, transaction) : contaEmVerificacao(contaId, transaction)), estava = await presa();
  await a.update({ situacao: limpar ? "limpo" : "confirmado", decididoPor: equipe.id, decididoEm: agora(), decisaoNota: conferirNota(nota) }, { transaction });
  await Auditoria.create({ contaId: equipe.id, acao: `alerta.${decisao}`, alvo: a.empresaId ?? contaId, detalhe: { alerta: id, origem: a.origem, doc: a.doc, aceitou: limpar && aceitar }, ip, em: agora() }, { transaction });
  if (limpar) {
    const { aceitar: aceita, soltar } = ORIGENS[a.origem];
    if (aceitar && !aceita) throw naoPermitido("sem-aceite", "Libere a conta sem aceitar o arquivo e responda em Documentos.");
    await (aceitar ? aceita : soltar)?.(equipe, a, { funcoes }, ip, transaction);
    if (estava && !(await presa())) await avisar({ chave: `verificada:${id}`, ...(await avisoDeFim(a, transaction)) }, transaction);
    else await mudou(a.empresaId ? { empresa: a.empresaId } : { conta: contaId }, transaction);
  }
  return verAlerta(a);
});
