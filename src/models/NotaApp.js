import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const NotaApp = sequelize.define("NotaApp", {
  contaId: { type: T.UUID, primaryKey: true }, nota: T.INTEGER, texto: T.TEXT,
}, { tableName: "notas_app" });
