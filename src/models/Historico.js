import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Cada mudança de uma participação: quem, quando, e a hora que o celular informou. É a prova em uma disputa. */
export const Historico = sequelize.define("Historico", {
  id: { type: T.BIGINT, primaryKey: true, autoIncrement: true },
  participacaoId: T.UUID, de: T.TEXT, para: T.TEXT, por: T.UUID, acao: T.TEXT, detalhe: T.JSONB, informadoEm: T.DATE, em: { type: T.DATE, defaultValue: T.NOW },
}, { tableName: "participacao_historico", timestamps: false });
