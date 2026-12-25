import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Um Pix para a pessoa: o da semana ou um adiantado. */
export const Repasse = sequelize.define("Repasse", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, dia: T.DATEONLY, tipo: T.TEXT, centavos: T.BIGINT, taxaCentavos: T.BIGINT, situacao: T.TEXT, motivo: T.TEXT, idExterno: T.TEXT,
  chaveMascarada: T.TEXT, semana: T.DATEONLY, pagoEm: T.DATE, previstoEm: T.DATE, regraVersao: T.INTEGER,
}, { tableName: "repasses" });
