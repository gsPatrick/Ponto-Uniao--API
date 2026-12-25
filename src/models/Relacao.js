import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** favorito e bloqueado são da empresa; escondida é da pessoa. Um lado nunca fica sabendo do outro. */
export const Relacao = sequelize.define("Relacao", {
  empresaId: { type: T.UUID, primaryKey: true }, contaId: { type: T.UUID, primaryKey: true }, tipo: { type: T.TEXT, primaryKey: true },
  criadoEm: { type: T.DATE, defaultValue: T.NOW },
}, { tableName: "relacoes", timestamps: false });
