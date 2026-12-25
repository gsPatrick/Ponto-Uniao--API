import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Modelo de missão que a empresa guarda para publicar de novo. */
export const Modelo = sequelize.define("Modelo", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  empresaId: T.UUID, dados: T.JSONB,
}, { tableName: "modelos" });
