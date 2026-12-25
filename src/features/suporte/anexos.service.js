/**
 * Anexos da conversa. Três passos: reservar o lugar, mandar o conteúdo para /arquivos/:id/conteudo e enviar a mensagem com os ids.
 * Vários por conversa: cada um tem o próprio papel, então nenhum troca o anterior.
 */
import { randomUUID } from "node:crypto";
import { QueryTypes } from "sequelize";
import { contar } from "../../middlewares/limite.js";
import { Anexo, Arquivo, Auditoria, Pedido, sequelize } from "../../models/index.js";
import { ler } from "../../providers/armazenamento/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { miniatura } from "../../utils/imagem.js";
import { limparNome, nomeCerto } from "../../utils/nome-arquivo.js";
import { agora } from "../../utils/relogio.js";
import { prepararEnvio, tirarDoDisco } from "../arquivos/arquivos.service.js";
import { PAPEL_ANEXO } from "../arquivos/arquivos.constants.js";
import { ANEXOS_DA_EQUIPE_POR_DIA, ANEXOS_POR_DIA } from "./suporte.constants.js";

const SUMIU = "Não encontramos este arquivo.";
const TIPO = { "application/pdf": "pdf" };
/** `tipo` pode crescer (áudio, vídeo): a tela mostra o nome e o botão de baixar do que não conhece. */
export const verAnexo = (x, daEquipe) => ({ id: x.arquivoId, tipo: TIPO[x.arquivo.mime] ?? "imagem", nome: nomeCerto(x.nome, x.arquivo.mime), tamanho: x.arquivo.tamanho, endereco: `/v1/${daEquipe ? "equipe" : "suporte"}/anexos/${x.arquivoId}` });

export async function prepararAnexo(conta, { nome }) {
  await contar(`anexos:${conta.id}`, conta.tipo === "equipe" ? ANEXOS_DA_EQUIPE_POR_DIA : ANEXOS_POR_DIA, 86400, "Você enviou muitos anexos hoje. Escreva a mensagem sem anexo ou tente amanhã.");
  return sequelize.transaction(async (transaction) => {
    const envio = await prepararEnvio(conta.id, PAPEL_ANEXO + randomUUID(), transaction);
    await Anexo.create({ arquivoId: envio.id, nome: limparNome(nome) }, { transaction });
    return envio;
  });
}
/** Trava os anexos desta conta que ainda não foram enviados. Outro dono, já usado ou inexistente: não volta. */
const livres = (contaId, ids, transaction) => sequelize.query(`SELECT a.id, a.situacao FROM arquivos a JOIN anexos x ON x.arquivo_id = a.id
  WHERE a.id IN (:ids) AND a.conta_id = :contaId AND x.pedido_id IS NULL ORDER BY a.id FOR UPDATE OF a, x`, { replacements: { ids, contaId }, type: QueryTypes.SELECT, transaction });

/** Dentro da transação da mensagem: ou vão a mensagem e todos os anexos, ou nada. */
export async function prenderAnexos(contaId, ids, { pedidoId, mensagemId = null }, transaction) {
  if (!ids.length) return;
  const prontos = (await livres(contaId, ids, transaction)).filter((a) => a.situacao === "pronto");
  if (prontos.length !== ids.length) throw naoPermitido("anexo-nao-chegou", "Um anexo não chegou inteiro. Tire e anexe de novo.", { campo: "anexos" });
  for (const [ordem, arquivoId] of ids.entries()) await Anexo.update({ pedidoId, mensagemId, ordem }, { where: { arquivoId }, transaction });
  // Mexer na linha avisa a limpeza que estiver olhando agora: o anexo deixou de ser sobra.
  await sequelize.query("UPDATE arquivos SET atualizado_em = :agora WHERE id IN (:ids)", { replacements: { ids, agora: agora() }, transaction });
}
/** Tirar antes de enviar. Depois de enviado, faz parte da conversa. */
export async function tirarAnexo(conta, id) {
  await sequelize.transaction(async (transaction) => {
    if (!(await livres(conta.id, [id], transaction)).length) throw naoExiste(SUMIU);
    await Arquivo.destroy({ where: { id }, transaction });
  });
  await tirarDoDisco([id]);
}
async function conteudoDe(x, mini) {
  const { mime } = x.arquivo, inteiro = await ler(x.arquivoId);
  return { mime, nome: nomeCerto(x.nome, mime), conteudo: mini && mime !== "application/pdf" ? await miniatura(inteiro) : inteiro };
}
const achar = async (id) => { const x = await Anexo.findByPk(id, { include: { model: Arquivo, as: "arquivo", where: { situacao: "pronto" } } }); if (!x) throw naoExiste(SUMIU); return x; };
/** `onde` é o alcance da pessoa: quem não vê o pedido não vê o anexo, e recebe a mesma resposta de quando ele não existe. */
export async function abrirAnexo(conta, onde, id, mini) {
  const x = await achar(id);
  const ok = x.pedidoId ? await Pedido.count({ where: { id: x.pedidoId, ...onde } }) : x.arquivo.contaId === conta.id;
  if (!ok) throw naoExiste(SUMIU);
  return conteudoDe(x, mini);
}
export async function abrirAnexoDaEquipe(equipe, id, mini, ip) {
  const x = await achar(id);
  if (!x.pedidoId && x.arquivo.contaId !== equipe.id) throw naoExiste(SUMIU);
  if (x.pedidoId) await Auditoria.create({ contaId: equipe.id, acao: "anexo.abrir", alvo: x.pedidoId, detalhe: { arquivo: id, ...(mini && { mini }) }, ip });
  return conteudoDe(x, mini);
}
