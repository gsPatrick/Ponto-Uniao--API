import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Missão salva ou com "avise-me". */
export const ListaPessoa = sequelize.define("ListaPessoa", {
  contaId: { type: T.UUID, primaryKey: true }, missaoId: { type: T.UUID, primaryKey: true }, tipo: { type: T.TEXT, primaryKey: true },
  criadoEm: { type: T.DATE, defaultValue: T.NOW },
}, { tableName: "listas_pessoa", timestamps: false });
