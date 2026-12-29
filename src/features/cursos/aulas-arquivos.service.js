/**
 * O que a equipe anexa em uma aula. Foto e PDF seguem o caminho dos outros arquivos: reservar o lugar e mandar para /arquivos/:id/conteudo.
 * O vídeo vem em pedaços de PARTE bytes: a internet que cai no meio repete só um pedaço, a tela mostra o quanto já foi, e a API nunca
 * segura o vídeo inteiro na memória, nem ao receber nem ao mostrar.
 */
import { randomUUID } from "node:crypto";
import { Op, QueryTypes } from "sequelize";
import { regra } from "../../config/regras.js";
import { Arquivo, ArquivoParte, sequelize } from "../../models/index.js";
import { guardar, ler } from "../../providers/armazenamento/index.js";
import { AppError, invalido, naoExiste } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { PAPEL_CURSO } from "../arquivos/arquivos.constants.js";
import { anotarParaApagar, prepararEnvio } from "../arquivos/arquivos.service.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";

export const PARTE = 4 * 2 ** 20;
const DO_CURSO = { [Op.like]: `${PAPEL_CURSO}%` };
const quantas = (tamanho) => Math.ceil(tamanho / PARTE);
/** MP4 e o MOV do iPhone começam com o tamanho da caixa e "ftyp". */
const ehVideo = (b) => b.length > 12 && b.subarray(4, 8).toString("latin1") === "ftyp" && !/^(heic|heix|mif1|msf1|avif)/.test(b.subarray(8, 12).toString("latin1"));

export const prepararArquivo = (conta) => prepararEnvio(conta.id, PAPEL_CURSO + randomUUID());
export async function prepararVideo(conta, { tamanho }) {
  if (tamanho > regra.CURSO_VIDEO_MB * 2 ** 20) throw new AppError(413, "grande-demais", `O vídeo passa de ${regra.CURSO_VIDEO_MB} MB. Envie um menor, ou aumente o limite em Sistema, Cursos.`);
  const a = await Arquivo.create({ contaId: conta.id, papel: PAPEL_CURSO + randomUUID(), mime: "", tamanho });
  return { id: a.id, parteBytes: PARTE, partes: quantas(tamanho) };
}
async function chegando(conta, id, transaction) {
  const a = await Arquivo.findOne({ where: { id, contaId: conta.id, papel: DO_CURSO, situacao: "esperando" }, lock: !!transaction, transaction });
  if (!a) throw naoExiste("Este envio não existe mais. Escolha o vídeo de novo.");
  return a;
}
/** Repetir o mesmo pedaço troca o anterior: a resposta pode ter se perdido no caminho. */
export async function receberParte(conta, id, n, conteudo) {
  const a = await chegando(conta, id), total = quantas(a.tamanho);
  if (n >= total || !Buffer.isBuffer(conteudo) || conteudo.length !== (n === total - 1 ? a.tamanho - n * PARTE : PARTE)) throw invalido("arquivo", "Uma parte do vídeo chegou incompleta. Tente de novo.");
  if (n === 0 && !ehVideo(conteudo)) throw invalido("arquivo", "Este arquivo não é um vídeo MP4 ou MOV.");
  const parte = randomUUID();
  await guardar(parte, conteudo);
  try {
    await sequelize.transaction(async (transaction) => {
      await chegando(conta, id, transaction);
      await ArquivoParte.destroy({ where: { arquivoId: id, n }, transaction });
      await ArquivoParte.create({ id: parte, arquivoId: id, n, tamanho: conteudo.length }, { transaction });
      await sequelize.query("UPDATE arquivos SET atualizado_em = :agora WHERE id = :id", { replacements: { id, agora: agora() }, transaction }); // ainda chegando: a limpeza espera
    });
  } catch (e) { await anotarParaApagar([parte]); throw e; }
}
export const concluirVideo = (conta, id) => sequelize.transaction(async (transaction) => {
  const pronto = await Arquivo.findOne({ where: { id, contaId: conta.id, papel: DO_CURSO, situacao: "pronto" }, transaction });
  if (pronto) return { id, tipo: pronto.mime, tamanho: pronto.tamanho };
  const a = await chegando(conta, id, transaction);
  if (await ArquivoParte.count({ where: { arquivoId: id }, transaction }) !== quantas(a.tamanho)) throw invalido("arquivo", "O vídeo não chegou inteiro. Tente de novo.");
  await a.update({ situacao: "pronto", mime: "video/mp4" }, { transaction }); // o MOV do iPhone é da mesma família, e com este nome todo navegador tenta abrir
  return { id, tipo: a.mime, tamanho: a.tamanho };
});

const usados = (cursos) => cursos.flatMap((c) => (c.lessons ?? []).filter((l) => l.file).map((l) => ({ id: l.file, tipo: l.type, aula: l.title })));
const SERVE = { leitura: /^image\//, video: /^video\//, arquivo: /^application\/pdf$/ };
/** Ao salvar os cursos: só entra arquivo que chegou inteiro e é do tipo da aula. Mexer na data, também nos que saem, dá o prazo da limpeza a partir de hoje. */
export async function prenderArquivos(cursos, antes, transaction) {
  const novos = usados(cursos), ids = [...new Set([...novos, ...usados(antes)].map((u) => u.id))];
  if (!ids.length) return;
  const achou = await sequelize.query("UPDATE arquivos SET atualizado_em = :agora WHERE id IN (:ids) AND papel LIKE :papel AND situacao = 'pronto' RETURNING id, mime", { replacements: { ids, papel: `${PAPEL_CURSO}%`, agora: agora() }, type: QueryTypes.SELECT, transaction });
  const tipos = new Map(achou.map((a) => [a.id, a.mime]));
  const ruim = novos.find((u) => !SERVE[u.tipo].test(tipos.get(u.id) ?? ""));
  if (ruim) throw invalido("dado-invalido", `O arquivo da aula "${ruim.aula}" não está mais guardado. Envie de novo.`, { campo: "lessons" });
}
/** Quem faz o curso abre só o que está em um curso de agora. A equipe vê também o que acabou de enviar. */
export async function abrirArquivo(id, { daEquipe = false } = {}) {
  if (!daEquipe && !usados((await conteudoAtual()).cursos).some((u) => u.id === id)) throw naoExiste();
  const a = await Arquivo.findOne({ where: { id, papel: DO_CURSO, situacao: "pronto" } });
  if (!a) throw naoExiste();
  const partes = await ArquivoParte.findAll({ where: { arquivoId: id }, order: [["n", "ASC"]], raw: true });
  return { mime: a.mime, tamanho: a.tamanho, partes: partes.length ? partes : [{ id: a.id, tamanho: a.tamanho }] };
}
/** Os bytes de `de` até `ate`, um pedaço de cada vez. */
export async function* pedacos(partes, de, ate) {
  let inicio = 0;
  for (const p of partes) {
    const fim = inicio + p.tamanho - 1;
    if (fim >= de && inicio <= ate) yield (await ler(p.id)).subarray(Math.max(0, de - inicio), Math.min(p.tamanho, ate - inicio + 1));
    if (fim >= ate) return;
    inicio = fim + 1;
  }
}
const [SOBRA_DIAS, TIRADO_DIAS] = [1, 30]; // enviado e nunca salvo; tirado do curso, para dar tempo de voltar atrás
export async function arquivosDeCursoSoltos() {
  const EM = (qual) => `EXISTS (SELECT 1 FROM conteudos_versoes v WHERE v.chave = 'cursos' ${qual} AND v.valor::text LIKE '%' || a.id || '%')`, AGORA = "AND v.versao = (SELECT max(versao) FROM conteudos_versoes WHERE chave = 'cursos')";
  await sequelize.query(`DELETE FROM arquivos a WHERE a.papel LIKE 'curso:%' AND a.situacao = 'pronto' AND a.atualizado_em < CAST(:agora AS timestamptz) - interval '${SOBRA_DIAS} day'
    AND NOT ${EM(AGORA)} AND (a.atualizado_em < CAST(:agora AS timestamptz) - interval '${TIRADO_DIAS} days' OR NOT ${EM("")})`, { replacements: { agora: agora() } }); // o gatilho anota o conteúdo, e a limpeza tira
}
