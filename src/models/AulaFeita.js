import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Aula que a pessoa já terminou. O curso inteiro fica em CursoFeito. */
export const AulaFeita = sequelize.define("AulaFeita", {
  contaId: { type: T.UUID, primaryKey: true }, curso: { type: T.TEXT, primaryKey: true }, aula: { type: T.TEXT, primaryKey: true }, em: { type: T.DATE, defaultValue: T.NOW },
}, { tableName: "aulas_feitas", timestamps: false });
