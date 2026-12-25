import { DOCUMENTOS, documentoDe } from "../../config/conteudo/documentos.js";
import { Arquivo, Conta, Documento, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { abrir as abrirArquivo, prepararEnvio } from "../arquivos/arquivos.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { exigirResponsavel } from "../suporte/quem.service.js";
import { areaDe, doCadastro, estadoDe, lerDocumentos, verPedidoDeDocumento } from "./documentos.service.js";

const SEM_ACESSO = "Os documentos ficam com quem responde pela conta.";
/** `selfie` é o papel que só aceita foto; os outros aceitam foto ou PDF. */
const papelDe = (doc) => (doc.photo ? doc.id : `doc:${doc.id}`);
/** `trocar`: a pessoa tocou em "Enviar outro" em um documento que já está com a equipe ou aprovado. Volta para análise. */
async function podeEnviar(q, tipo, trocar, transaction) {
  exigirResponsavel(q, SEM_ACESSO);
  const lidos = await lerDocumentos(q, transaction);
  const linha = lidos.linhas.get(tipo);
  if (!DOCUMENTOS[areaDe(q)].some((d) => d.id === tipo) && !linha) throw naoExiste("Não encontramos este documento.");
  const doc = documentoDe(areaDe(q), tipo);
  const estado = estadoDe(doc, lidos);
  if (trocar) return { doc, linha };
  if (estado === "analise") throw conflito("em-analise", "Este documento já está em análise.");
  if (estado === "ok" && !linha?.pedido) throw naoPermitido("ja-aprovado", "Este documento já foi aprovado.");
  return { doc, linha };
}
/** Primeiro passo: reserva o lugar do arquivo. */
export async function preparar(q, tipo, trocar) {
  const { doc } = await podeEnviar(q, tipo, trocar);
  return prepararEnvio(q.conta.id, papelDe(doc));
}
/** Segundo passo, com o arquivo já guardado: entra na fila da equipe. */
export const confirmar = (q, tipo, arquivoId, trocar) => sequelize.transaction(async (transaction) => {
  await Conta.findByPk(q.conta.id, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  const { doc, linha } = await podeEnviar(q, tipo, trocar, transaction);
  const arquivo = await Arquivo.findOne({ where: { id: arquivoId, contaId: q.conta.id, papel: papelDe(doc), situacao: "pronto" }, transaction });
  if (!arquivo) throw naoPermitido("sem-arquivo", "O arquivo ainda não chegou. Envie de novo.", { campo: "arquivo" });
  const campos = { situacao: "analise", arquivoId, enviadoEm: agora(), decididoPor: null };
  const d = linha ? await linha.update(campos, { transaction }) : await Documento.create({ contaId: q.conta.id, tipo, pedido: false, motivo: "", ...campos }, { transaction });
  d.arquivo = arquivo;
  await mudou({ conta: q.conta.id }, transaction);
  return { doc: tipo, state: "analise", docPedido: d.pedido ? verPedidoDeDocumento(d) : null };
});
/** O RG de outro Responsável é dele: só os papéis da empresa são divididos. */
export async function abrir(q, tipo, parte) {
  exigirResponsavel(q, SEM_ACESSO);
  const { linhas, arquivos } = await lerDocumentos(q);
  const doc = documentoDe(areaDe(q), tipo);
  const partes = doCadastro(doc, arquivos);
  const a = linhas.get(tipo)?.arquivo ?? (parte && parte !== "arquivo" ? partes.find((x) => x.papel === parte) : partes[0]);
  if (!a || (a.contaId !== q.conta.id && tipo === "responsavel")) throw naoExiste("Este documento ainda não foi enviado.");
  return abrirArquivo({ id: a.contaId, tipo: q.conta.tipo }, a.id, q.ip);
}
