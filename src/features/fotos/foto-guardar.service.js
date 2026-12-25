import { randomUUID } from "node:crypto";
import { Arquivo, Conta, Empresa, sequelize } from "../../models/index.js";
import { guardar, ler } from "../../providers/armazenamento/index.js";
import { conflito, naoExiste } from "../../utils/app-error.js";
import { encaixar, prepararBase, primeiroCorte, recortar, TAMANHOS } from "../../utils/foto.js";
import { anotarParaApagar, tirarDoDisco } from "../arquivos/arquivos.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { daLogo, PAPEL, RECORTES, TODOS } from "./fotos.constants.js";
import { camposDaFoto } from "./foto-endereco.service.js";

/** dono: { contaId } para a pessoa; { contaId, empresaId } para a logo, em que contaId é quem enviou. */
const prefixoDe = ({ empresaId }) => (empresaId ? daLogo(empresaId) : "");
const onde = (dono, papeis) => ({ papel: papeis.map((p) => prefixoDe(dono) + p), situacao: "pronto", ...(!dono.empresaId && { contaId: dono.contaId }) });
const VEZES = 4;
const MUDOU = Symbol("a foto mudou enquanto o corte era feito");

/**
 * Troca de uma vez, com o dono travado: dois envios juntos nunca deixam duas fotos. `prontos` é { papel: { mime, conteudo } }.
 * O conteúdo sobe antes de travar o banco: com o armazenamento lento, só este envio espera. `base`: a foto que serviu para o corte.
 */
async function trocar(dono, papeis, prontos, base) {
  const arquivos = Object.entries(prontos).map(([papel, a]) => ({ id: randomUUID(), papel, ...a })), novos = arquivos.map((a) => a.id);
  if (novos.length) await anotarParaApagar(novos); // se a API cair antes do fim, a limpeza recolhe
  try {
    const subidas = await Promise.allSettled(arquivos.map((a) => guardar(a.id, a.conteudo)));
    for (const s of subidas) if (s.status === "rejected") throw s.reason;
    const antigos = await sequelize.transaction(async (transaction) => {
      await (dono.empresaId ? Empresa : Conta).findByPk(dono.empresaId || dono.contaId, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
      if (base && !(await Arquivo.count({ where: { id: base }, transaction }))) throw MUDOU;
      const antes = await Arquivo.findAll({ where: onde(dono, papeis), transaction });
      await Arquivo.destroy({ where: { id: antes.map((a) => a.id) }, transaction });
      await Arquivo.bulkCreate(arquivos.map((a) => ({ id: a.id, contaId: dono.contaId, papel: prefixoDe(dono) + a.papel, mime: a.mime, tamanho: a.conteudo.length, situacao: "pronto" })), { transaction });
      if (novos.length) await sequelize.query("DELETE FROM arquivos_apagar WHERE id IN (:novos)", { replacements: { novos }, transaction });
      await mudou(dono.empresaId ? { empresa: dono.empresaId } : { conta: dono.contaId }, transaction);
      return antes.map((a) => a.id);
    });
    await tirarDoDisco(antigos);
  } catch (e) { await tirarDoDisco(novos); throw e; }
}
async function recortes(base, corte) {
  const fotos = await recortar(base, corte);
  return {
    ...Object.fromEntries(TAMANHOS.map((t) => [PAPEL[t], { mime: "image/webp", conteudo: fotos[t] }])),
    [PAPEL.corte]: { mime: "application/json", conteudo: Buffer.from(JSON.stringify({ ...corte, w: base.w, h: base.h })) },
  };
}
export async function salvarFoto(dono, imagem, corte) {
  const base = await prepararBase(imagem);
  const prontos = { ...(await recortes(base, corte.z ? encaixar(base, corte) : primeiroCorte(base))), [PAPEL.base]: { mime: "image/jpeg", conteudo: base.conteudo } };
  await trocar(dono, TODOS, prontos);
  return camposDaFoto(dono);
}
/** "Ajustar": corta de novo a foto que já está guardada, sem outro envio. */
export async function ajustarFoto(dono, corte) {
  for (let vez = 1; ; vez++) {
    const linhas = await Arquivo.findAll({ where: onde(dono, [PAPEL.base, PAPEL.corte]) });
    if (linhas.length < 2) throw naoExiste("Adicione uma foto primeiro.");
    const idDe = (papel) => linhas.find((a) => a.papel === prefixoDe(dono) + papel).id;
    try {
      const { w, h } = JSON.parse(await ler(idDe(PAPEL.corte)));
      const base = { conteudo: await ler(idDe(PAPEL.base)), w, h };
      await trocar(dono, RECORTES, await recortes(base, encaixar(base, corte)), idDe(PAPEL.base));
      return camposDaFoto(dono);
    } catch (e) { if (vez === VEZES || (e !== MUDOU && e.statusCode !== 404)) throw e === MUDOU ? conflito("foto-mudou", "A foto mudou em outro aparelho. Abra de novo.") : e; }
  }
}
export const removerFoto = (dono) => trocar(dono, TODOS, {});
