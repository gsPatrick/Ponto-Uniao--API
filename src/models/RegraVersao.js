import { DataTypes as T } from "sequelize";
import { guardar, temVersao } from "../config/regras-versoes.js";
import { sequelize } from "../config/database.js";

/** Todas as regras em cada versão. O banco recusa mudar e apagar: voltar atrás é publicar outra. */
export const RegraVersao = sequelize.define("RegraVersao", {
  versao: { type: T.INTEGER, primaryKey: true }, valores: T.JSONB, mudancas: T.JSONB, por: T.UUID, porNome: T.TEXT, motivo: T.TEXT, ip: T.TEXT, em: T.DATE,
}, { tableName: "regras_versoes", timestamps: false });

/** Traz do banco as versões que faltam nesta cópia da API. */
export async function carregarRegras(versoes, transaction) {
  const faltam = [...new Set(versoes)].filter((v) => v && !temVersao(v));
  if (faltam.length) for (const r of await RegraVersao.findAll({ where: { versao: faltam }, attributes: ["versao", "valores"], raw: true, hooks: false, transaction })) guardar(r.versao, r.valores);
}
function versoesEm(x, achadas) {
  if (Array.isArray(x)) for (const y of x) versoesEm(y, achadas);
  else if (x?.dataValues) {
    if (x.dataValues.regraVersao) achadas.add(x.dataValues.regraVersao);
    for (const nome of x._options?.includeNames ?? []) versoesEm(x.dataValues[nome], achadas);
  }
}
/** Todo registro lido por um model já chega com as regras dele prontas em `regrasDe(x.regraVersao)`. */
sequelize.addHook("afterFind", async (achado, opcoes) => {
  const achadas = new Set();
  versoesEm(achado, achadas);
  await carregarRegras(achadas, opcoes.transaction);
});
