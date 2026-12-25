import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const AvisoLido = sequelize.define("AvisoLido", {
  contaId: { type: T.UUID, primaryKey: true }, chave: { type: T.TEXT, primaryKey: true }, em: { type: T.DATE, defaultValue: T.NOW },
}, { tableName: "avisos_lidos", timestamps: false });
