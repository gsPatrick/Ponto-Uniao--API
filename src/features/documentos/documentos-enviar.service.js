import { DOCUMENTOS, documentoDe, LIBERAM_PUBLICAR } from "../../config/conteudo/documentos.js";
import { Arquivo, Auditoria, Conta, Documento, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { abrir as abrirArquivo, prepararEnvio, soltar, tirarDoDisco } from "../arquivos/arquivos.service.js";
import { travarPessoa, travarUnidades } from "../alertas/alertas.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { versaoDoConteudo } from "../conteudo/conteudos-ler.service.js";
import { contasDe, exigirResponsavel } from "../suporte/quem.service.js";
import { sobAlerta } from "../equipe-apoio/documento-alerta.service.js";
import { areaDe, doCadastro, estadoDe, lerDocumentos, verPedidoDeDocumento } from "./documentos.service.js";

const SEM_ACESSO = "Os documentos ficam com quem responde pela conta.";
/** Nunca o papel do cadastro: um envio sem confirmar tomaria o lugar da selfie já aprovada. */
const papelDe = (doc) => `doc:${doc.id}`;
/** `trocar`: a pessoa tocou em "Enviar outro" em um documento que já está com a equipe ou aprovado. Volta para análise. */
async function podeEnviar(q, tipo, trocar, transaction) {
  exigirResponsavel(q, SEM_ACESSO);
  const lidos = await lerDocumentos(q, transaction);
  const linha = lidos.linhas.get(tipo);
  if (!DOCUMENTOS[areaDe(q)].some((d) => d.id === tipo && d.ligado) && !linha) throw naoExiste("Não encontramos este documento.");
  if (linha && await sobAlerta(linha.id, transaction)) throw naoPermitido("fale-com-suporte", "Para trocar este documento, fale com o suporte.");
  const doc = documentoDe(areaDe(q), tipo);
  const estado = estadoDe(doc, lidos);
  if (trocar) return { doc, linha, estado, lidos };
  if (estado === "analise") throw conflito("em-analise", "Este documento já está em análise.");
  if (estado === "ok" && !linha?.pedido) throw naoPermitido("ja-aprovado", "Este documento já foi aprovado.");
  return { doc, linha, estado, lidos };
}
/** Primeiro passo: reserva o lugar do arquivo. */
export async function preparar(q, tipo, trocar) {
  const { doc } = await podeEnviar(q, tipo, trocar);
  return prepararEnvio(q.conta.id, papelDe(doc));
}
/** O que já valia antes deste envio. Troca em cima de troca continua comparando com o último aprovado. */
function anterioresDe({ doc, linha, estado, lidos }) {
  if (linha?.anteriores.length) return linha.anteriores;
  if (estado === "ok" && linha?.arquivoId) return [linha.arquivoId];
  return doCadastro(doc, lidos.arquivos).map((a) => a.id);
}
/** Segundo passo, com o arquivo já guardado: entra na fila da equipe. O aprovado fica guardado até ela decidir. */
export async function confirmar(q, tipo, arquivoId, trocar) {
  const { resposta, saem } = await sequelize.transaction(async (transaction) => {
    if (q.gestor && LIBERAM_PUBLICAR.includes(tipo)) await travarUnidades(await travarPessoa(q.conta.id, transaction), transaction); // trocar tira a aprovada: espera quem já publicava
    await Conta.findByPk(q.conta.id, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    // A equipe pode estar decidindo agora: quem chega depois espera e lê o resultado.
    await Documento.findAll({ where: { contaId: await contasDe(q, "dono", transaction), tipo }, attributes: ["id"], order: ["id"], lock: true, transaction });
    const pode = await podeEnviar(q, tipo, trocar, transaction), { doc, linha, estado } = pode;
    const arquivo = await Arquivo.findOne({ where: { id: arquivoId, contaId: q.conta.id, papel: papelDe(doc), situacao: "pronto" }, transaction });
    if (!arquivo) throw naoPermitido("sem-arquivo", "O arquivo ainda não chegou. Envie de novo.", { campo: "arquivo" });
    const responder = (d) => ({ doc: tipo, state: d.situacao, docPedido: d.pedido ? verPedidoDeDocumento(d) : null });
    if (linha?.arquivoId === arquivoId && estado !== "falta") return { resposta: responder(linha), saem: [] }; // o celular repetiu o pedido
    const anteriores = anterioresDe(pode).filter((id) => id !== arquivoId);
    const trocado = linha?.arquivoId && !anteriores.includes(linha.arquivoId) ? [linha.arquivoId] : [];
    const campos = { situacao: "analise", conteudoVersao: await versaoDoConteudo(transaction), arquivoId, enviadoEm: agora(), decididoPor: null, anteriores, ...(!linha?.pedido && { motivo: "" }), ...(estado === "ok" && !linha?.aprovadoEm && { aprovadoEm: arquivo.criadoEm }) }; // o do cadastro valia: `aprovadoEm` marca isso, e a tela usa a data do cadastro
    const d = linha ? await linha.update(campos, { transaction }) : await Documento.create({ contaId: q.conta.id, tipo, pedido: false, motivo: "", ...campos }, { transaction });
    d.arquivo = arquivo;
    if (estado === "ok") await Auditoria.create({ contaId: q.conta.id, acao: "documento.trocar", alvo: d.contaId, detalhe: { doc: tipo }, ip: q.ip }, { transaction });
    await mudou({ conta: q.conta.id }, transaction);
    return { resposta: responder(d), saem: await soltar(trocado.filter((id) => id !== arquivoId), papelDe(doc), transaction) };
  });
  await tirarDoDisco(saem);
  return resposta;
}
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
