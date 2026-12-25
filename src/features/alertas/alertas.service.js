/**
 * Alerta: a equipe desconfiou de um arquivo (carteira ou documento). Enquanto não limpa, a conta não faz reserva nova, se a regra
 * FRAUDE_BLOQUEIA_CONTA valia ao marcar. Reserva feita, saldo, Pix, curso e suporte continuam.
 * Documento de empresa trava a empresa inteira, pela regra FRAUDE_BLOQUEIA_EMPRESA: só não publica nem aumenta lugares. O que está no ar,
 * as horas, os pagamentos e a recarga continuam, para não prejudicar quem trabalha.
 * A pessoa só lê "em verificação": a palavra fraude, o motivo e a nota não saem em rota, aviso, e-mail nem código de erro dela.
 */
import { Op } from "sequelize";
import { ALERTA_FRAUDE, NOTA_MIN } from "../../config/conteudo/recusas.js";
import { Alerta, Auditoria, Autonomo, Conta, Empresa, Gestor, Unidade } from "../../models/index.js";
import { invalido, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { procuradorParado } from "../documentos/procuracao.service.js";
import { regrasAgora } from "../regras/regras.service.js";

/**
 * Esta pessoa enviou um arquivo com alerta aberto ou confirmado, dela ou da empresa? Então nada dela se apaga: nem documento, nem selfie.
 * Não olha `trava`: a regra só decide se a conta para. Por quanto tempo guardar depois de confirmado, o advogado ainda vai dizer;
 * até lá, só a equipe solta, ao limpar o alerta (Maturacao/13-regras-definidas.md).
 */
export const enviouSobAlerta = async (contaId, transaction) => (await Alerta.count({ where: { contaId, situacao: { [Op.ne]: "limpo" } }, transaction })) > 0;
export const empresaComAlerta = async (empresaId, transaction) => (await Alerta.count({ where: { empresaId, situacao: { [Op.ne]: "limpo" } }, transaction })) > 0;
/** Todas, por id. Quem está publicando trava a unidade: esperamos por ele, e quem vier depois lê o que mudou. Sempre com a empresa já travada. */
export const travarUnidades = (empresaId, transaction) => Unidade.findAll({ where: { empresaId }, attributes: ["id"], order: ["id"], lock: true, transaction });
/** Há alerta travando a conta? Aberto ou confirmado: limpar um não solta o outro. `trava` guarda a regra de quando a equipe marcou. */
export const contaEmVerificacao = async (contaId, transaction) => (await Alerta.count({ where: { contaId, empresaId: null, trava: true, situacao: { [Op.ne]: "limpo" } }, transaction })) > 0;
export const empresaEmVerificacao = async (empresaId, transaction) => (await Alerta.count({ where: { empresaId, trava: true, situacao: { [Op.ne]: "limpo" } }, transaction })) > 0;
/** O que todos os gestores leem. Se a empresa também estiver bloqueada, quem chama mostra o texto do bloqueio. */
export const EMPRESA_EM_VERIFICACAO = "A conta da empresa está em verificação. Por enquanto não dá para publicar. Se precisar, fale com o suporte.";
/** O bloqueio saiu: só promete publicar se não sobrou a verificação nem falta a procuração. */
export const textoLiberada = async (empresaId, transaction) => (await empresaEmVerificacao(empresaId, transaction) ? EMPRESA_EM_VERIFICACAO : await procuradorParado(empresaId, transaction) ? "O bloqueio saiu. Quem usa a conta com procuração só publica com ela aprovada." : "Você já pode publicar.");
/** Chamar com a unidade travada: quem marca o alerta espera por ela, e quem publica depois já o encontra. */
export async function exigirEmpresaVerificada(empresaId, transaction) {
  if (await empresaEmVerificacao(empresaId, transaction)) throw naoPermitido("conta-em-verificacao", EMPRESA_EM_VERIFICACAO);
}
/** Para listas e avisos em SQL: `conta` é a coluna com o id da pessoa. */
export const semVerificacaoSql = (conta) => `NOT EXISTS (SELECT 1 FROM alertas al WHERE al.conta_id = ${conta} AND al.empresa_id IS NULL AND al.trava AND al.situacao <> 'limpo')`;
/** Sempre antes de travar a carteira ou o documento: é a mesma fila da reserva e da exclusão da conta. Devolve a empresa de quem enviou, ou null. */
export async function travarPessoa(contaId, transaction) {
  const pessoa = await Autonomo.findByPk(contaId, { attributes: ["contaId"], lock: true, transaction });
  const gestor = pessoa ? null : await Gestor.findOne({ where: { contaId }, attributes: ["empresaId"], transaction });
  if (gestor) await Empresa.findByPk(gestor.empresaId, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  await Conta.findByPk(contaId, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  return gestor?.empresaId ?? null;
}
export function conferirNota(nota = "") {
  if (nota.trim().length < NOTA_MIN) throw invalido("nota", `Explique para a equipe o que você viu, em pelo menos ${NOTA_MIN} letras.`, { campo: "nota" });
  return nota.trim();
}
/** Chamar depois de `travarPessoa`. Grava a auditoria e avisa a pessoa, ou todos os gestores. `alvo`: id da carteira ou do documento. `doc`: tipo do documento. */
export async function abrirAlerta(equipe, { contaId, empresaId = null, origem, alvo, doc = "", recusa, nota }, ip, transaction) {
  const { versao, valores } = await regrasAgora(transaction), quando = agora();
  if (empresaId) await travarUnidades(empresaId, transaction);
  const jaTravada = await (empresaId ? empresaEmVerificacao(empresaId, transaction) : contaEmVerificacao(contaId, transaction));
  const a = await Alerta.create({ contaId, empresaId, origem, alvo, doc, recusa, nota: conferirNota(nota), trava: empresaId ? valores.FRAUDE_BLOQUEIA_EMPRESA : valores.FRAUDE_BLOQUEIA_CONTA, regraVersao: versao, abertoPor: equipe.id, abertoEm: quando }, { transaction });
  // A nota fica só no alerta: excluir a conta apaga de um lugar só.
  await Auditoria.create({ contaId: equipe.id, acao: ALERTA_FRAUDE, alvo: empresaId ?? contaId, detalhe: { alerta: a.id, origem, doc, recusa }, ip, em: quando }, { transaction });
  if (a.trava && !jaTravada) await avisar({ tipo: "evento", chave: `verificacao:${a.id}`, ...(empresaId
    ? { empresa: empresaId, titulo: "A conta da empresa está em verificação", texto: "Por enquanto não dá para publicar. Se precisar, fale com o suporte." }
    : { conta: contaId, titulo: "Sua conta está em verificação", texto: "Por enquanto não dá para reservar. Se precisar, fale com o suporte." }) }, transaction);
  return a;
}
