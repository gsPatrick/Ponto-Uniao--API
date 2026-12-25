import { DOCUMENTOS, documentoDe } from "../../config/conteudo/documentos.js";
import { Arquivo, Auditoria, Conta, Documento, Gestor, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { diaMes } from "../../utils/calendario.js";
import { emPartes } from "../../utils/paginar.js";
import { ver as verArquivo } from "../arquivos/arquivos.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { donosDe } from "./equipe-pedidos.service.js";

const AREA = { autonomo: "autonomo", gestor: "empresa" };
const COM_ARQUIVO = { model: Arquivo, as: "arquivo" };
const ver = (d, dono) => ({
  id: d.id, doc: d.tipo, name: documentoDe(dono?.area ?? "autonomo", d.tipo).name, state: d.situacao, pedido: d.pedido, motivo: d.motivo, ate: d.ate ?? "", enviadoEm: d.enviadoEm,
  arquivo: d.arquivo ? verArquivo(d.arquivo) : null, de: dono ?? null,
});
const reler = async (d) => ver(await d.reload({ include: COM_ARQUIVO }), (await donosDe([d.contaId])).get(d.contaId));
export async function listarDocumentos({ situacao, limite, cursor }) {
  const where = situacao === "analise" ? { situacao } : { situacao: "falta", pedido: true };
  const { rows, count } = await Documento.findAndCountAll({ where, include: COM_ARQUIVO, order: [[situacao === "analise" ? "enviadoEm" : "ate", "ASC"], ["id", "ASC"]], limit: limite, offset: cursor });
  const donos = await donosDe([...new Set(rows.map((d) => d.contaId))]);
  return emPartes(rows.map((d) => ver(d, donos.get(d.contaId))), count, { limite, cursor });
}
const prazo = (ate) => (ate ? `Envie até ${diaMes(ate)}.` : "Veja como enviar em Documentos.");
/** O documento da empresa é pedido a um Responsável: só ele abre a tela de Documentos. */
export async function pedirDocumento(equipe, contaId, { documento, motivo, ate }, ip) {
  const d = await sequelize.transaction(async (transaction) => {
    const conta = await Conta.findOne({ where: { id: contaId, excluidaEm: null }, lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    if (!conta || !AREA[conta.tipo]) throw naoExiste("Não encontramos esta conta.");
    if (conta.tipo === "gestor" && !(await Gestor.count({ where: { contaId, papel: "dono", removidoEm: null }, transaction }))) throw naoPermitido("nao-responsavel", "Peça o documento a quem responde pela empresa.");
    const tipo = DOCUMENTOS[AREA[conta.tipo]].find((x) => x.name === documento)?.id ?? documento;
    const antes = await Documento.findOne({ where: { contaId, tipo }, transaction });
    if (antes?.situacao === "analise") throw conflito("em-analise", "Este documento já foi enviado e espera a sua resposta.");
    // Pedido novo começa sem envio: é o que separa "falta" de "recusado" na tela da pessoa.
    const campos = { situacao: "falta", pedido: true, motivo, ate: ate ?? null, enviadoEm: null, decididoPor: equipe.id };
    const linha = antes ? await antes.update(campos, { transaction }) : await Documento.create({ contaId, tipo, ...campos }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "documento.pedir", alvo: contaId, detalhe: { doc: tipo, motivo, ate: ate ?? "" }, ip }, { transaction });
    await avisar({ conta: contaId, tipo: "evento", titulo: "Precisamos de um documento", texto: prazo(ate) }, transaction);
    return linha;
  });
  return reler(d);
}
export async function decidirDocumento(equipe, id, { decisao, motivo, ate }, ip) {
  const d = await sequelize.transaction(async (transaction) => {
    const linha = await Documento.findByPk(id, { lock: true, transaction });
    if (!linha) throw naoExiste("Não encontramos este documento.");
    if (linha.situacao !== "analise") throw naoPermitido("ja-decidido", "Este documento não está esperando resposta.");
    const aprovado = decisao === "aprovar";
    // Recusar é pedir outro: o motivo novo aparece no alto de Documentos.
    await linha.update({ ...(aprovado ? { situacao: "ok", pedido: false, motivo: "", ate: null } : { situacao: "falta", pedido: true, motivo, ate: ate ?? null }), decididoPor: equipe.id }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: `documento.${decisao}`, alvo: linha.contaId, detalhe: { doc: linha.tipo, motivo: motivo ?? "" }, ip }, { transaction });
    await avisar({ conta: linha.contaId, tipo: "evento", titulo: aprovado ? "Documento aprovado" : "Precisamos de outro envio", texto: aprovado ? "Você não precisa fazer mais nada." : prazo(ate) }, transaction);
    return linha;
  });
  return reler(d);
}
