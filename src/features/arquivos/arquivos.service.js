import { ARQUIVO_MB } from "../../config/regras.js";
import { Arquivo, Auditoria, sequelize } from "../../models/index.js";
import { apagar, guardar, ler } from "../../providers/armazenamento/index.js";
import { conflito, invalido, naoExiste } from "../../utils/app-error.js";
import { limparArquivo } from "../../utils/imagem.js";
import { log } from "../../utils/log.js";

const SO_FOTO = new Set(["selfie"]);

/** Reserva o lugar do arquivo e diz para onde enviar. */
export async function prepararEnvio(contaId, papel) {
  await Arquivo.destroy({ where: { contaId, papel, situacao: "esperando" } });
  const a = await Arquivo.create({ contaId, papel, mime: "" });
  return { id: a.id, enviarPara: `/v1/arquivos/${a.id}/conteudo`, metodo: "PUT", maximoMb: ARQUIVO_MB };
}
/** Recebe o conteúdo e troca o arquivo anterior do mesmo papel. */
export async function receber(conta, id, conteudo) {
  const a = await Arquivo.findOne({ where: { id, contaId: conta.id } });
  if (!a) throw naoExiste();
  if (a.situacao !== "esperando") throw conflito("ja-enviado", "Este arquivo já foi enviado.");
  if (!Buffer.isBuffer(conteudo) || !conteudo.length) throw invalido("arquivo", "O arquivo chegou vazio.");
  const limpo = await limparArquivo(conteudo, !SO_FOTO.has(a.papel));
  await guardar(a.id, limpo.conteudo);
  const antigos = await sequelize.transaction(async (transaction) => {
    const antes = await Arquivo.findAll({ where: { contaId: conta.id, papel: a.papel, situacao: "pronto" }, lock: true, transaction });
    for (const x of antes) await x.destroy({ transaction });
    await a.update({ situacao: "pronto", mime: limpo.mime, tamanho: limpo.conteudo.length }, { transaction });
    return antes;
  });
  for (const x of antigos) await apagar(x.id).catch((e) => log.warn({ motivo: e.message }, "arquivo antigo não foi apagado"));
  return ver(a);
}
/** A própria pessoa vê; a equipe também, e fica registrado quem abriu. */
export async function abrir(conta, id, ip) {
  const a = await Arquivo.findOne({ where: { id, situacao: "pronto" } });
  if (!a || (a.contaId !== conta.id && conta.tipo !== "equipe")) throw naoExiste();
  if (conta.tipo === "equipe") await Auditoria.create({ contaId: conta.id, acao: "arquivo.abrir", alvo: a.contaId, detalhe: { papel: a.papel }, ip });
  return { mime: a.mime, conteudo: await ler(a.id) };
}
export const ver = (a) => ({ id: a.id, papel: a.papel, tipo: a.mime, tamanho: a.tamanho, em: a.atualizadoEm, endereco: `/v1/arquivos/${a.id}/conteudo` });
export const arquivosDe = async (contaId, transaction) => Object.fromEntries((await Arquivo.findAll({ where: { contaId, situacao: "pronto" }, transaction })).map((a) => [a.papel, a]));
