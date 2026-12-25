/** O documento que valia antes de uma troca, e o que acontece com um documento quando a equipe limpa o alerta sobre ele. */
import { Op } from "sequelize";
import { voltaAValer } from "../../config/conteudo/documentos.js";
import { Alerta, Arquivo, Auditoria, Documento } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { anotarParaApagar, soltar as soltarArquivos } from "../arquivos/arquivos.service.js";
import { avisar } from "../avisos/avisar.service.js";

export const VALE = { situacao: "ok", pedido: false, ate: null, anteriores: [] };
export const VOLTOU = { titulo: "O arquivo novo não foi aceito", texto: "O documento que já estava aprovado voltou a valer." };
export const APROVADO = { titulo: "Documento aprovado", texto: "Você não precisa fazer mais nada." };
/** Enquanto há alerta aberto ou confirmado, este documento não recebe outro envio: o arquivo sob suspeita precisa continuar guardado. */
export const sobAlerta = async (documentoId, transaction) => (await Alerta.count({ where: { origem: "documento", alvo: documentoId, situacao: { [Op.ne]: "limpo" } }, transaction })) > 0;
/**
 * O aprovado de antes, se ainda puder valer. `aprovadoEm` vazio quer dizer que ele já não valia: a equipe pediu outro (venceu, mudou) ou o recusou.
 * Quais documentos nunca voltam: `voltaAValer`, em config/conteudo/documentos.js.
 * Os do cadastro continuam lá, com o papel deles: basta soltar o arquivo novo.
 */
export async function anteriorDe(linha, transaction) {
  if (!voltaAValer(linha.tipo) || !linha.aprovadoEm || !linha.anteriores.length) return null;
  const [velho] = await Arquivo.findAll({ where: { id: linha.anteriores, situacao: "pronto" }, transaction });
  const proprio = velho?.papel === `doc:${linha.tipo}`;
  return velho ? { arquivoId: proprio ? velho.id : null, enviadoEm: proprio ? velho.criadoEm : null } : null;
}
const papelDe = (linha) => `doc:${linha.tipo}`;
/** Sai do banco aqui, e do disco na próxima limpeza: a transação é de quem respondeu o alerta. */
const largar = async (linha, ids, transaction) => { const saem = await soltarArquivos(ids, papelDe(linha), transaction); if (saem.length) await anotarParaApagar(saem, transaction); };
const recusado = async ({ alvo }, transaction) => { const d = await Documento.findByPk(alvo, { lock: true, transaction }); return d?.situacao === "falta" ? d : null; };
const anotar = (equipe, linha, acao, detalhe, ip, transaction) => Auditoria.create({ contaId: equipe.id, acao, alvo: linha.contaId, detalhe: { doc: linha.tipo, depoisDoAlerta: true, ...detalhe }, ip, em: agora() }, { transaction });

/** O alerta foi limpo e o documento era bom: passa a valer. */
export async function aceitarDocumento(equipe, alerta, _, ip, transaction) {
  const d = await recusado(alerta, transaction);
  if (!d?.arquivoId) throw naoPermitido("ja-decidido", "Este documento já mudou. Limpe o alerta e responda o documento na fila dele.");
  const saem = d.anteriores.filter((id) => id !== d.arquivoId);
  await d.update({ ...VALE, motivo: "", aprovadoEm: agora(), decididoPor: equipe.id }, { transaction });
  await largar(d, saem, transaction);
  await anotar(equipe, d, "documento.aprovar", {}, ip, transaction);
  await avisar({ conta: d.contaId, tipo: "evento", ...APROVADO }, transaction);
}
/** Sem suspeita, mas não aceito: o aprovado de antes volta a valer. Sem ele, a pessoa pode enviar de novo. */
export async function soltarDocumento(equipe, alerta, _, ip, transaction) {
  const d = await recusado(alerta, transaction);
  if (!d) return;
  const volta = await anteriorDe(d, transaction), suspeito = d.arquivoId;
  await d.update({ ...(volta ? { ...VALE, ...volta, motivo: "Este arquivo não foi aceito. Se quiser, envie outro." } : { motivo: "Este arquivo não foi aceito. Envie outro, com tudo legível." }), decididoPor: equipe.id }, { transaction });
  if (volta && suspeito) await largar(d, [suspeito], transaction);
  await anotar(equipe, d, "documento.soltar", { voltou: !!volta }, ip, transaction);
  await avisar({ conta: d.contaId, tipo: "evento", ...(volta ? VOLTOU : { titulo: "Precisamos de outro envio", texto: "Veja como enviar em Documentos." }) }, transaction);
}
