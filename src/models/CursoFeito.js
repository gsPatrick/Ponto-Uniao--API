import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const CursoFeito = sequelize.define("CursoFeito", {
  contaId: { type: T.UUID, primaryKey: true }, curso: { type: T.TEXT, primaryKey: true }, em: { type: T.DATE, defaultValue: T.NOW },
}, { tableName: "cursos_feitos", timestamps: false });
