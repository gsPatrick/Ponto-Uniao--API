import { randomUUID } from "node:crypto";
import { Arquivo, Conta, Empresa, sequelize } from "../../models/index.js";
import { apagar, guardar, ler } from "../../providers/armazenamento/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { encaixar, prepararBase, primeiroCorte, recortar, TAMANHOS } from "../../utils/foto.js";
import { log } from "../../utils/log.js";
import { mudou } from "../avisos/avisar.service.js";
import { daLogo, PAPEL, RECORTES, TODOS } from "./fotos.constants.js";
import { camposDaFoto } from "./foto-endereco.service.js";

/** dono: { contaId } para a pessoa; { contaId, empresaId } para a logo, em que contaId é quem enviou. */
const prefixoDe = ({ empresaId }) => (empresaId ? daLogo(empresaId) : "");
const onde = (dono, papeis) => ({ papel: papeis.map((p) => prefixoDe(dono) + p), situacao: "pronto", ...(!dono.empresaId && { contaId: dono.contaId }) });
const limparDisco = (ids) => Promise.all(ids.map((id) => apagar(id).catch((e) => log.warn({ motivo: e.message }, "foto antiga não foi apagada"))));

/** Troca de uma vez, com o dono travado: dois envios juntos nunca deixam duas fotos. `gerar` devolve { papel: { mime, conteudo } }. */
async function trocar(dono, papeis, gerar) {
  const novos = [];
  try {
    const antigos = await sequelize.transaction(async (transaction) => {
      await (dono.empresaId ? Empresa : Conta).findByPk(dono.empresaId || dono.contaId, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
      const arquivos = Object.entries(await gerar(transaction)).map(([papel, a]) => ({ id: randomUUID(), papel, ...a }));
      novos.push(...arquivos.map((a) => a.id));
      for (const a of arquivos) await guardar(a.id, a.conteudo);
      const antes = await Arquivo.findAll({ where: onde(dono, papeis), transaction });
      await Arquivo.destroy({ where: { id: antes.map((a) => a.id) }, transaction });
      await Arquivo.bulkCreate(arquivos.map((a) => ({ id: a.id, contaId: dono.contaId, papel: prefixoDe(dono) + a.papel, mime: a.mime, tamanho: a.conteudo.length, situacao: "pronto" })), { transaction });
      await mudou(dono.empresaId ? { empresa: dono.empresaId } : { conta: dono.contaId }, transaction);
      return antes.map((a) => a.id);
    });
    await limparDisco(antigos);
  } catch (e) { await limparDisco(novos); throw e; }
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
  await trocar(dono, TODOS, () => prontos);
  return camposDaFoto(dono);
}
/** "Ajustar": corta de novo a foto que já está guardada, sem outro envio. */
export async function ajustarFoto(dono, corte) {
  await trocar(dono, RECORTES, async (transaction) => {
    const linhas = await Arquivo.findAll({ where: onde(dono, [PAPEL.base, PAPEL.corte]), transaction });
    if (linhas.length < 2) throw naoExiste("Adicione uma foto primeiro.");
    const achar = (papel) => ler(linhas.find((a) => a.papel === prefixoDe(dono) + papel).id);
    const { w, h } = JSON.parse(await achar(PAPEL.corte));
    const base = { conteudo: await achar(PAPEL.base), w, h };
    return recortes(base, encaixar(base, corte));
  });
  return camposDaFoto(dono);
}
export const removerFoto = (dono) => trocar(dono, TODOS, () => ({}));
