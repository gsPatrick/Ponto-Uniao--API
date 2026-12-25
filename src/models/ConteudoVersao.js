import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/**
 * Cada troca de conteúdo, inteira. O número é um só para todas as chaves: com ele se sabe o que valia em qualquer registro.
 * O banco recusa mudar e apagar: voltar atrás é publicar outra. `inicial`: veio do código, e não da equipe.
 */
export const ConteudoVersao = sequelize.define("ConteudoVersao", {
  versao: { type: T.INTEGER, primaryKey: true }, chave: T.TEXT, valor: T.JSONB, mudancas: T.JSONB, inicial: { type: T.BOOLEAN, defaultValue: false },
  por: T.UUID, porNome: T.TEXT, motivo: T.TEXT, ip: T.TEXT, em: T.DATE,
}, { tableName: "conteudos_versoes", timestamps: false });
