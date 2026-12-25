import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Auditoria = sequelize.define("Auditoria", {
  id: { type: T.BIGINT, primaryKey: true, autoIncrement: true },
  contaId: T.UUID, acao: T.TEXT, alvo: { type: T.TEXT, defaultValue: "" }, detalhe: { type: T.JSONB, defaultValue: {} }, ip: { type: T.TEXT, defaultValue: "" }, em: { type: T.DATE, defaultValue: T.NOW },
}, { tableName: "auditoria", timestamps: false });
