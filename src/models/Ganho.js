import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Nasce quando as horas são confirmadas. Sem `repasseId`, ainda não foi pago. */
export const Ganho = sequelize.define("Ganho", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, participacaoId: T.UUID, missaoId: T.UUID, centavos: T.BIGINT, repasseId: T.UUID, repassePrevisto: T.DATEONLY, regraVersao: T.INTEGER, voltaDe: T.UUID, modo: { type: T.TEXT, defaultValue: "manual" },
}, { tableName: "ganhos" });
