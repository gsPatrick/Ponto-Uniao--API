import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Gasto que a própria pessoa anota. */
export const Gasto = sequelize.define("Gasto", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, tipo: T.TEXT, centavos: T.BIGINT, dia: T.DATEONLY, nota: T.TEXT,
}, { tableName: "gastos" });
