/** Documentos da pessoa ou da empresa: os do cadastro já valem, e a equipe pode pedir outros. */
import { DOCUMENTOS, documentoDe } from "../../config/conteudo/documentos.js";
import { Arquivo, Cadastro, Documento } from "../../models/index.js";
import { diaEm } from "../../utils/tempo.js";
import { contasDe } from "../suporte/quem.service.js";

export const areaDe = (q) => (q.gestor ? "empresa" : "autonomo");
/** { linhas: Map(tipo → documento), arquivos: Map(papel → arquivo) }. Na empresa, junta o que os Responsáveis enviaram. */
export async function lerDocumentos(q, transaction) {
  const contaId = await contasDe(q, "dono", transaction);
  const opcoes = { order: [["atualizadoEm", "DESC"]], transaction };
  const linhas = await Documento.findAll({ where: { contaId }, include: { model: Arquivo, as: "arquivo" }, ...opcoes });
  const arquivos = await Arquivo.findAll({ where: { contaId, situacao: "pronto" }, ...opcoes });
  const primeiro = (lista, chave) => lista.reduce((mapa, x) => (mapa.has(x[chave]) ? mapa : mapa.set(x[chave], x)), new Map());
  return { contas: contaId, linhas: primeiro(linhas, "tipo"), arquivos: primeiro(arquivos, "papel") };
}
export const doCadastro = (doc, arquivos) => doc.do.map((papel) => arquivos.get(papel)).filter(Boolean);
export const estadoDe = (doc, { linhas, arquivos }) => linhas.get(doc.id)?.situacao ?? (doCadastro(doc, arquivos).length ? "ok" : "falta");
/** Os da lista da área e os que a equipe pediu fora dela. */
export const todosDe = (area, { linhas }) => [...DOCUMENTOS[area], ...[...linhas.keys()].filter((id) => !DOCUMENTOS[area].some((d) => d.id === id)).map((id) => documentoDe(area, id))];

const FOTO = (a) => (a.mime === "application/pdf" ? "Arquivo em PDF" : "Foto");
/** `recusado`: já houve um envio para este pedido, e o motivo é o da recusa. */
export const verPedidoDeDocumento = (d) => ({ doc: d.tipo, motivo: d.motivo, ate: d.ate ?? "", situacao: d.situacao === "analise" ? "analise" : "", ...(d.situacao === "falta" && d.enviadoEm && { recusado: true, enviado: diaEm(d.enviadoEm) }), ...(d.situacao === "analise" && { arquivo: d.arquivo ? FOTO(d.arquivo) : "Foto", enviado: diaEm(d.enviadoEm) }) });
/** A tela mostra um por vez: primeiro o que ainda depende da pessoa, pelo prazo mais curto. */
export function pedidoAtual(linhas) {
  const ordem = (d) => `${d.situacao === "analise" ? 1 : 0}${d.ate ?? "9999"}`;
  const [d] = [...linhas.values()].filter((x) => x.pedido).sort((a, b) => ordem(a).localeCompare(ordem(b)));
  return d ? verPedidoDeDocumento(d) : null;
}
/** `documentos` e `docPedido` de `settings`. */
export async function situacaoDosDocumentos(q) {
  const lidos = await lerDocumentos(q);
  return { documentos: Object.fromEntries(todosDe(areaDe(q), lidos).map((d) => [d.id, estadoDe(d, lidos)])), docPedido: pedidoAtual(lidos.linhas) };
}
const data = (quando) => (quando ? diaEm(quando).split("-").reverse().join("/") : "");
/** O grupo "Enviados": cada documento com situação, datas e os arquivos que dá para abrir. */
export async function enviados(q) {
  const lidos = await lerDocumentos(q);
  const cadastros = new Map((await Cadastro.findAll({ where: { contaId: lidos.contas }, attributes: ["contaId", "enviadoEm", "decididoEm"] })).map((c) => [c.contaId, c]));
  const itens = todosDe(areaDe(q), lidos).map((doc) => {
    const [linha, estado, partes] = [lidos.linhas.get(doc.id), estadoDe(doc, lidos), doCadastro(doc, lidos.arquivos)];
    const cadastro = cadastros.get(partes[0]?.contaId);
    const enviado = linha?.enviadoEm ?? (linha ? null : cadastro?.enviadoEm);
    const aprovado = estado === "ok" ? (linha ? linha.atualizadoEm : cadastro?.decididoEm) : null;
    const arquivos = linha?.arquivo ? ["arquivo"] : partes.map((a) => a.papel);
    return {
      id: doc.id, name: doc.name, text: doc.text, hint: doc.hint, icon: doc.icon, photo: !!doc.photo, state: estado,
      details: estado === "falta" ? [] : [["Tipo", doc.tipo], ["Enviado em", data(enviado)], ["Aprovado em", data(aprovado)]].filter(([, v]) => v),
      arquivos: arquivos.map((parte) => ({ parte, endereco: `/v1/documentos/${encodeURIComponent(doc.id)}/arquivo?parte=${parte}` })),
    };
  });
  return { documentos: Object.fromEntries(itens.map((d) => [d.id, d.state])), docPedido: pedidoAtual(lidos.linhas), enviados: itens };
}
