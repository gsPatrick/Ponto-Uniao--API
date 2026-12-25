import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Reacao = sequelize.define("Reacao", {
  contaId: { type: T.UUID, primaryKey: true }, dica: { type: T.TEXT, primaryKey: true }, reacao: T.TEXT,
}, { tableName: "reacoes", timestamps: false });
