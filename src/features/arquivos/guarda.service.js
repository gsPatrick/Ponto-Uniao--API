/**
 * Documento que fica depois da saída, com dia marcado para apagar. A regra lida é a do momento da saída, e o dia fica gravado no arquivo.
 * GUARDA_DOCUMENTOS_MESES: de quem exclui a conta; 0 apaga na hora. GUARDA_CONTRATO_MESES: da empresa que encerra; 0 é sem prazo.
 */
import { Op, QueryTypes } from "sequelize";
import { DOCUMENTOS } from "../../config/conteudo/documentos.js";
import { Arquivo, Auditoria, sequelize } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { regrasAgora } from "../regras/regras-ler.service.js";
import { DA_EMPRESA, ehDocumento } from "./arquivos.constants.js";

const consultar = (sql, replacements, transaction) => sequelize.query(sql, { replacements: { agora: agora(), ...replacements }, type: QueryTypes.SELECT, transaction });
const marcar = async (ids, meses, transaction) => (ids.length ? (await consultar("UPDATE arquivos SET guardar_ate = CAST(:agora AS timestamptz) + :meses * interval '1 month' WHERE id IN (:ids) RETURNING id", { ids, meses }, transaction)).map((a) => a.id) : []);

/** Dos arquivos que sairiam com a conta, marca os documentos que a regra manda guardar. Devolve os ids que ficam. */
export async function guardarDaPessoa(arquivos, transaction) {
  const { GUARDA_DOCUMENTOS_MESES: meses } = (await regrasAgora(transaction)).valores;
  return new Set(meses ? await marcar(arquivos.filter((a) => a.situacao === "pronto" && ehDocumento(a.papel) && !DA_EMPRESA.includes(a.papel)).map((a) => a.id), meses, transaction) : []);
}
/** A empresa encerrou: contrato e procuração ganham o dia de sair. */
export async function guardarDaEmpresa(contaIds, transaction) {
  const { GUARDA_CONTRATO_MESES: meses } = (await regrasAgora(transaction)).valores;
  if (!meses || !contaIds.length) return;
  await marcar((await Arquivo.findAll({ where: { contaId: contaIds, papel: DA_EMPRESA }, attributes: ["id"], transaction })).map((a) => a.id), meses, transaction);
}
/** Map conta → até quando: quem excluiu a conta e ainda tem documento guardado. */
export const contasGuardadas = async () => new Map((await consultar("SELECT conta_id, max(guardar_ate) AS ate FROM arquivos WHERE guardar_ate > :agora AND papel NOT IN (:empresa) GROUP BY conta_id", { empresa: DA_EMPRESA })).map((l) => [l.conta_id, l.ate]));
const NOMES = { frente: "Documento, frente", verso: "Documento, verso", selfie: "Selfie", carteira: "Carteira de trabalho" };
const nomeDe = (papel) => NOMES[papel] ?? Object.values(DOCUMENTOS).flat().find((d) => papel === `doc:${d.id}`)?.name ?? "Documento";
export const guardadosDe = async (contaId) => (await Arquivo.findAll({ where: { contaId, papel: { [Op.notIn]: DA_EMPRESA }, guardarAte: { [Op.gt]: agora() } }, order: [["papel", "ASC"], ["id", "ASC"]] }))
  .map((a) => ({ id: a.id, nome: nomeDe(a.papel), tipo: a.mime, ate: diaEm(a.guardarAte), endereco: `/v1/arquivos/${a.id}/conteudo` }));
const PEDIDO_VALE_MIN = 24 * 60;
/** Documento de quem já saiu só abre para quem registrou o pedido oficial há pouco, em `verRegistros`. */
export async function exigirPedido(equipe, a) {
  if (!a.guardarAte || DA_EMPRESA.includes(a.papel)) return;
  const ok = await Auditoria.count({ where: { contaId: equipe.id, acao: "acesso.ver-registros", alvo: a.contaId, em: { [Op.gt]: daqui({ minutos: -PEDIDO_VALE_MIN }) } } });
  if (!ok) throw naoPermitido("pede-motivo", "Esta pessoa excluiu a conta. Registre o pedido oficial antes de abrir o documento.");
}
/** Tarefa da limpeza: o prazo passou. O gatilho do banco anota o conteúdo para sair do armazenamento. */
export async function apagarGuardados() {
  for (;;) {
    const saiu = await consultar("DELETE FROM arquivos WHERE id IN (SELECT id FROM arquivos WHERE guardar_ate <= :agora ORDER BY guardar_ate LIMIT 500) RETURNING id");
    if (saiu.length < 500) return;
  }
}
