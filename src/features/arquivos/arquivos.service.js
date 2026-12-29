import { Op, QueryTypes } from "sequelize";
import { DOCUMENTOS } from "../../config/conteudo/documentos.js";
import { Arquivo, Auditoria, sequelize } from "../../models/index.js";
import { apagar, guardar, ler } from "../../providers/armazenamento/index.js";
import { conflito, invalido, naoExiste } from "../../utils/app-error.js";
import { limparArquivo } from "../../utils/imagem.js";
import { log } from "../../utils/log.js";
import { daqui } from "../../utils/relogio.js";
import { exigirPedido } from "./guarda.service.js";
import { ehAnexo, ehDoCurso, ehDoSeguro, maximoMb, PAPEL_ANEXO, PAPEL_COMUNIDADE, PAPEL_CURSO, PAPEL_SEGURO } from "./arquivos.constants.js";

/** "Só foto" é do painel, documento por documento. A selfie é sempre foto. */
const soFoto = (papel) => ["selfie", "camiseta"].includes(papel) || papel === "doc:selfie" || Object.values(DOCUMENTOS).flat().some((d) => d.photo && papel === `doc:${d.id}`);
/**
 * Documento em análise, aprovado ou guardado para comparar não sai quando outro arquivo chega: só a decisão libera.
 * Da carteira ficam a que está com a equipe, a última aceita, que pode voltar a valer, e a que tem alerta sem resposta.
 */
const EM_USO = `SELECT a.id FROM arquivos a JOIN documentos d ON d.arquivo_id = a.id OR a.id = ANY(d.anteriores) WHERE a.conta_id = :contaId AND a.papel = :papel
  UNION SELECT s.arquivo_id FROM camisetas s WHERE s.conta_id = :contaId AND :papel = 'camiseta' AND s.arquivo_id IS NOT NULL AND s.estado = 'analise'
  UNION SELECT s.arquivo_id FROM camisetas s WHERE s.conta_id = :contaId AND :papel = 'camiseta-pix' AND s.arquivo_id IS NOT NULL AND s.estado IN ('pagamento','pedida','separada','pronta')
  UNION SELECT c.arquivo_id FROM carteiras c WHERE c.conta_id = :contaId AND :papel = 'carteira' AND c.arquivo_id IS NOT NULL AND (c.situacao = 'analise'
    OR c.id = (SELECT u.id FROM carteiras u WHERE u.conta_id = :contaId AND u.situacao = 'aceita' ORDER BY u.enviada_em DESC LIMIT 1) OR EXISTS (SELECT 1 FROM alertas al WHERE al.alvo = c.id AND al.situacao <> 'limpo'))`;

/** Reserva o lugar do arquivo e diz para onde enviar. */
export async function prepararEnvio(contaId, papel, transaction) {
  await Arquivo.destroy({ where: { contaId, papel, situacao: "esperando" }, transaction });
  const a = await Arquivo.create({ contaId, papel, mime: "" }, { transaction });
  return { id: a.id, enviarPara: `/v1/arquivos/${a.id}/conteudo`, metodo: "PUT", maximoMb: maximoMb(papel) };
}
/** O lugar reservado por esta conta, ainda sem conteúdo. */
export async function esperado(conta, id) {
  const a = await Arquivo.findOne({ where: { id, contaId: conta.id } });
  if (!a) throw naoExiste();
  if (a.situacao === "pronto") throw conflito("ja-enviado", "Este arquivo já foi enviado.");
  return a;
}
const PRESO_MIN = 2; // a API caiu no meio de um envio: depois disso, dá para mandar de novo
/** Um envio de cada vez: dois juntos gravariam um conteúdo com o tipo do outro. */
async function reservar(id) {
  const [n] = await Arquivo.update({ situacao: "recebendo" }, { where: { id, [Op.or]: [{ situacao: "esperando" }, { situacao: "recebendo", atualizadoEm: { [Op.lt]: daqui({ minutos: -PRESO_MIN }) } }] } });
  if (!n) throw conflito("em-andamento", "Este arquivo ainda está chegando. Espere um pouco.");
}
/** Lista do que precisa sair do armazenamento. A limpeza repete até sair, mesmo com ele fora do ar. */
export const anotarParaApagar = (ids, transaction) => sequelize.query("INSERT INTO arquivos_apagar (id) VALUES :linhas ON CONFLICT (id) DO UPDATE SET em = now()", { replacements: { linhas: ids.map((id) => [id]) }, transaction });
/** Recebe o conteúdo e troca o arquivo anterior do mesmo papel, se ninguém mais precisa dele. */
export async function receber(conta, id, conteudo) {
  const a = await esperado(conta, id);
  if (!Buffer.isBuffer(conteudo) || !conteudo.length) throw invalido("arquivo", "O arquivo chegou vazio.");
  const limpo = await limparArquivo(conteudo, !soFoto(a.papel) && !a.papel.startsWith(PAPEL_COMUNIDADE) && !ehDoSeguro(a.papel));
  await reservar(id);
  try { await guardar(a.id, limpo.conteudo); } catch (e) { await Arquivo.update({ situacao: "esperando" }, { where: { id, situacao: "recebendo" } }); throw e; }
  const antigos = await sequelize.transaction(async (transaction) => {
    const emUso = new Set((await sequelize.query(EM_USO, { replacements: { contaId: conta.id, papel: a.papel }, type: QueryTypes.SELECT, transaction })).map((x) => x.id));
    const antes = (await Arquivo.findAll({ where: { contaId: conta.id, papel: a.papel, situacao: "pronto" }, lock: true, transaction })).filter((x) => !emUso.has(x.id));
    for (const x of antes) await x.destroy({ transaction });
    const [n, [novo]] = await Arquivo.update({ situacao: "pronto", mime: limpo.mime, tamanho: limpo.conteudo.length }, { where: { id, situacao: "recebendo" }, returning: true, transaction });
    if (!n) return null;
    a.set(novo.get());
    return antes;
  });
  // Tirado, ou a conta foi excluída, enquanto o conteúdo chegava.
  if (!antigos) { await anotarParaApagar([id]); await tirarDoDisco([id]); throw naoExiste(); }
  await tirarDoDisco(antigos.map((x) => x.id));
  return ver(a);
}
/** Depois que a transação valer: o banco já não aponta para eles. */
export const tirarDoDisco = async (ids) => { for (const id of ids) await apagar(id).catch((e) => log.warn({ motivo: e.message }, "arquivo antigo não foi apagado")); };
/** Solta, na transação, os arquivos deste papel. Devolve os que devem sair do disco depois. */
export async function soltar(ids, papel, transaction) {
  const saem = ids.length ? await Arquivo.findAll({ where: { id: ids, papel }, transaction }) : [];
  for (const x of saem) await x.destroy({ transaction });
  return saem.map((x) => x.id);
}
/** A própria pessoa vê; a equipe também, e fica registrado quem abriu. */
export async function abrir(conta, id, ip) {
  const a = await Arquivo.findOne({ where: { id, situacao: "pronto" } });
  if (!a || ehAnexo(a.papel) || ehDoSeguro(a.papel) || ehDoCurso(a.papel) || (a.contaId !== conta.id && conta.tipo !== "equipe")) throw naoExiste();
  if (conta.tipo === "equipe") await exigirPedido(conta, a);
  if (conta.tipo === "equipe") await Auditoria.create({ contaId: conta.id, acao: "arquivo.abrir", alvo: a.contaId, detalhe: { papel: a.papel }, ip });
  return { mime: a.mime, conteudo: await ler(a.id) };
}
export const ver = (a) => ({ id: a.id, papel: a.papel, tipo: a.mime, tamanho: a.tamanho, em: a.atualizadoEm, endereco: `/v1/arquivos/${a.id}/conteudo` });
export const arquivosDe = async (contaId, transaction) => Object.fromEntries((await Arquivo.findAll({ where: { contaId, situacao: "pronto", papel: { [Op.notLike]: { [Op.all]: [`${PAPEL_ANEXO}%`, `${PAPEL_COMUNIDADE}%`, `${PAPEL_SEGURO}%`, `${PAPEL_CURSO}%`] } } }, transaction })).map((a) => [a.papel, a]));
