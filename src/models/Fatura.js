import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Sem `unidadeId`, a fatura é da empresa inteira. */
export const Fatura = sequelize.define("Fatura", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  empresaId: T.UUID, unidadeId: T.UUID, competencia: T.TEXT, vencimento: T.DATEONLY, fechadaEm: T.DATE, totalCentavos: T.BIGINT,
  taxaCentavos: T.BIGINT, situacao: T.TEXT, pagaEm: T.DATE, metodo: T.TEXT, notaFiscal: T.TEXT, regraVersao: T.INTEGER,
}, { tableName: "faturas" });
