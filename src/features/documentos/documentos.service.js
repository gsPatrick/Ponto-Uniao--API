/** Documentos da pessoa ou da empresa: os do cadastro já valem, e a equipe pode pedir outros. */
import { DOCUMENTOS, documentoDe } from "../../config/conteudo/documentos.js";
import { Arquivo, Cadastro, Documento } from "../../models/index.js";
import { diaEm } from "../../utils/tempo.js";
import { sobAlerta } from "../equipe-apoio/documento-alerta.service.js";
import { nomeNaEpoca } from "../conteudo/listas.service.js";
import { contasDe } from "../suporte/quem.service.js";

export const areaDe = (q) => (q.gestor ? "empresa" : "autonomo");
/** { linhas: Map(tipo → documento), arquivos: Map(papel → arquivo) }. Na empresa, junta o que os Responsáveis enviaram. */
export const lerDocumentos = async (q, transaction) => lerDasContas(await contasDe(q, "dono", transaction), transaction);
export async function lerDasContas(contaId, transaction) {
  const opcoes = { order: [["atualizadoEm", "DESC"]], transaction };
  const linhas = await Documento.findAll({ where: { contaId }, include: { model: Arquivo, as: "arquivo" }, ...opcoes });
  const arquivos = await Arquivo.findAll({ where: { contaId, situacao: "pronto" }, ...opcoes });
  const primeiro = (lista, chave) => lista.reduce((mapa, x) => (mapa.has(x[chave]) ? mapa : mapa.set(x[chave], x)), new Map());
  return { contas: contaId, linhas: primeiro(linhas, "tipo"), arquivos: primeiro(arquivos, "papel") };
}
export const doCadastro = (doc, arquivos) => doc.do.map((papel) => arquivos.get(papel)).filter(Boolean);
export const estadoDe = (doc, { linhas, arquivos }) => linhas.get(doc.id)?.situacao ?? (doCadastro(doc, arquivos).length ? "ok" : "falta");
/**
 * O documento está valendo agora? Em análise, pedido de novo, recusado ou nunca enviado: não.
 * Para a reserva: chame na transação dela, com `{ conta }`. Só vale para ação nova; reserva feita não cai.
 */
export async function documentoValendo(q, tipo, transaction) {
  return estadoDe(documentoDe(areaDe(q), tipo), await lerDocumentos(q, transaction)) === "ok";
}
/** Os ligados da área, os desligados que a pessoa já tem e os que a equipe pediu fora da lista. */
export const todosDe = (area, { linhas }) => [...DOCUMENTOS[area].filter((d) => d.ligado || linhas.has(d.id)), ...[...linhas.keys()].filter((id) => !DOCUMENTOS[area].some((d) => d.id === id)).map((id) => documentoDe(area, id))];

const FOTO = (a) => (a.mime === "application/pdf" ? "Arquivo em PDF" : "Foto");
/** `suporte`: não dá para enviar outro agora, só falar com a equipe. A tela não diz por quê. `recusado`: já houve um envio para este pedido, e o motivo é o da recusa. */
export const verPedidoDeDocumento = (d, suporte = false) => ({ doc: d.tipo, motivo: d.motivo, ate: d.ate ?? "", situacao: d.situacao === "analise" ? "analise" : "", ...(d.situacao === "falta" && d.enviadoEm && { recusado: true, enviado: diaEm(d.enviadoEm) }), ...(suporte && { suporte }), ...(d.situacao === "analise" && { arquivo: d.arquivo ? FOTO(d.arquivo) : "Foto", enviado: diaEm(d.enviadoEm) }) });
/** A tela mostra um por vez: primeiro o que ainda depende da pessoa, pelo prazo mais curto. */
export async function pedidoAtual(linhas) {
  const ordem = (d) => `${d.situacao === "analise" ? 1 : 0}${d.ate ?? "9999"}`;
  const [d] = [...linhas.values()].filter((x) => x.pedido).sort((a, b) => ordem(a).localeCompare(ordem(b)));
  return d ? verPedidoDeDocumento(d, d.situacao === "falta" && await sobAlerta(d.id)) : null;
}
/** Aprovado que a pessoa trocou e a equipe ainda não decidiu: { doc: dia da troca }. Enquanto está aqui, não vale. */
const trocadosDe = (linhas) => Object.fromEntries([...linhas.values()].filter((d) => d.situacao === "analise" && d.anteriores.length).map((d) => [d.tipo, diaEm(d.enviadoEm)]));
/** Troca recusada por erro de envio: { doc: motivo }. O anterior voltou a valer, e a pessoa precisa saber que o novo não serviu. */
const recusadosDe = (linhas) => Object.fromEntries([...linhas.values()].filter((d) => d.situacao === "ok" && d.motivo).map((d) => [d.tipo, d.motivo]));
/** Os que já chegaram alguma vez, no cadastro ou depois. A tela da empresa mostra estes mesmo desligados no painel. */
const jaEnviados = (docs, { linhas, arquivos }) => docs.filter((d) => linhas.get(d.id)?.enviadoEm || doCadastro(d, arquivos).length).map((d) => d.id);
/** `documentos`, `enviados` (só na empresa), `trocados`, `recusados` e `docPedido` de `settings`. Tudo calculado: a tela só lê, porque decide se o documento está valendo. */
export async function situacaoDosDocumentos(q) {
  const lidos = await lerDocumentos(q), docs = todosDe(areaDe(q), lidos);
  return { documentos: Object.fromEntries(docs.map((d) => [d.id, estadoDe(d, lidos)])), ...(q.gestor && { enviados: jaEnviados(docs, lidos) }), trocados: trocadosDe(lidos.linhas), recusados: recusadosDe(lidos.linhas), docPedido: await pedidoAtual(lidos.linhas) };
}
const data = (quando) => (quando ? diaEm(quando).split("-").reverse().join("/") : "");
/** O grupo "Enviados": cada documento com situação, datas e os arquivos que dá para abrir. */
export async function enviados(q) {
  const lidos = await lerDocumentos(q);
  const cadastros = new Map((await Cadastro.findAll({ where: { contaId: lidos.contas }, attributes: ["contaId", "enviadoEm", "decididoEm"] })).map((c) => [c.contaId, c]));
  const itens = await Promise.all(todosDe(areaDe(q), lidos).map(async (doc) => {
    const [linha, estado, partes] = [lidos.linhas.get(doc.id), estadoDe(doc, lidos), doCadastro(doc, lidos.arquivos)];
    const cadastro = cadastros.get(partes[0]?.contaId);
    const proprio = linha && !(estado === "ok" && !linha.arquivoId); // o do cadastro que voltou a valer usa as datas do cadastro
    const enviado = proprio ? linha.enviadoEm : cadastro?.enviadoEm;
    const aprovado = estado === "ok" ? (proprio ? linha.aprovadoEm : cadastro?.decididoEm) : null;
    const arquivos = linha?.arquivo ? ["arquivo"] : partes.map((a) => a.papel);
    return {
      id: doc.id, name: linha?.enviadoEm ? await nomeNaEpoca("documentos", areaDe(q), doc.id, linha.conteudoVersao) : doc.name, // o que já foi enviado fica com o nome do dia
      text: doc.text, hint: doc.hint, icon: doc.icon, photo: !!doc.photo, state: estado,
      details: estado === "falta" ? [] : [["Tipo", doc.tipo], ["Enviado em", data(enviado)], ["Aprovado em", data(aprovado)]].filter(([, v]) => v),
      arquivos: arquivos.map((parte) => ({ parte, endereco: `/v1/documentos/${encodeURIComponent(doc.id)}/arquivo?parte=${parte}` })),
    };
  }));
  return { documentos: Object.fromEntries(itens.map((d) => [d.id, d.state])), docPedido: await pedidoAtual(lidos.linhas), enviados: itens };
}
