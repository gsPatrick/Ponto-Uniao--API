/** Onde ver cada foto. Uma consulta por lista, nunca uma por pessoa. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { ler } from "../../providers/armazenamento/index.js";
import { log } from "../../utils/log.js";
import { daLogo, PAPEL } from "./fotos.constants.js";

/**
 * `area` é quem vai olhar: "autonomo", "empresa" ou "equipe". Vai no endereço porque uma imagem não envia X-Area,
 * e as duas áreas podem estar abertas no mesmo navegador. Foto nova, id novo: o endereço pode ser guardado.
 */
export const enderecoFoto = (id, area, tamanho = 128) => (!id ? "" : area === "equipe" ? `/v1/equipe/${tamanho === "inteira" ? `eu/foto/${id}` : `fotos/${id}/${tamanho}`}` : `/v1/fotos/${area}/${id}/${tamanho}`);

/** Map contaId → endereço, para a equipe. Esconder a foto em Privacidade vale para as lojas. */
export async function fotosParaEquipe(contaIds, tamanho = 128) {
  if (!contaIds.length) return new Map();
  const linhas = await sequelize.query("SELECT conta_id AS conta, id FROM arquivos WHERE conta_id IN (:ids) AND papel = :papel AND situacao = 'pronto'", { replacements: { ids: [...new Set(contaIds)], papel: PAPEL[512] }, type: QueryTypes.SELECT });
  return new Map(linhas.map((l) => [l.conta, `/v1/equipe/fotos/${l.id}/${tamanho}`]));
}
/** Map contaId → endereço, para a loja. Quem escondeu a foto em Privacidade fica de fora. A lista já deve ser só de quem reservou ali. */
export async function fotosDePessoas(contaIds, tamanho = 128, transaction) {
  const ids = [...new Set(contaIds)];
  if (!ids.length) return new Map();
  const linhas = await sequelize.query(`SELECT a.conta_id AS conta, a.id FROM arquivos a JOIN contas c ON c.id = a.conta_id
    WHERE a.conta_id IN (:ids) AND a.papel = :papel AND a.situacao = 'pronto' AND c.excluida_em IS NULL AND coalesce(c.preferencias->>'fotoLojas', 'true') <> 'false'`,
  { replacements: { ids, papel: PAPEL[512] }, type: QueryTypes.SELECT, transaction });
  return new Map(linhas.map((l) => [l.conta, enderecoFoto(l.id, "empresa", tamanho)]));
}
/** Map empresaId → endereço da logo. */
export async function logosDe(empresaIds, { area = "autonomo", tamanho = 128, transaction } = {}) {
  const ids = [...new Set(empresaIds)];
  if (!ids.length) return new Map();
  const linhas = await sequelize.query("SELECT papel, id FROM arquivos WHERE papel IN (:papeis) AND situacao = 'pronto'", { replacements: { papeis: ids.map((id) => daLogo(id) + PAPEL[512]) }, type: QueryTypes.SELECT, transaction });
  return new Map(linhas.map((l) => [l.papel.split(":")[1], enderecoFoto(l.id, area, tamanho)]));
}
/** Os três campos que a tela de ajuste lê: foto, fotoBase { src, w, h } e fotoCorte { x, y, z, r }. Só para o dono. */
export async function camposDaFoto({ contaId, empresaId, equipe }) {
  const prefixo = empresaId ? daLogo(empresaId) : "";
  const linhas = await sequelize.query(`SELECT papel, id FROM arquivos WHERE papel IN (:papeis) AND situacao = 'pronto' ${empresaId ? "" : "AND conta_id = :contaId"}`,
    { replacements: { contaId, papeis: [PAPEL[512], PAPEL.base, PAPEL.corte].map((p) => prefixo + p) }, type: QueryTypes.SELECT });
  const id = (papel) => linhas.find((l) => l.papel === prefixo + papel)?.id;
  const area = empresaId ? "empresa" : equipe ? "equipe" : "autonomo";
  const foto = enderecoFoto(id(PAPEL[512]), area, 512);
  // Sem o corte guardado a foto continua aparecendo; só não dá para ajustar.
  const corte = foto && await ler(id(PAPEL.corte)).then(JSON.parse, (e) => { log.warn({ motivo: e.message }, "corte da foto não foi lido"); return null; });
  if (!corte) return { foto, fotoBase: null, fotoCorte: null };
  const { w, h, ...fotoCorte } = corte;
  return { foto, fotoBase: { src: enderecoFoto(id(PAPEL.base), area, "inteira"), w, h }, fotoCorte };
}
