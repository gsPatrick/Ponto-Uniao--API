import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Arquivo = sequelize.define("Arquivo", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, papel: T.TEXT, mime: T.TEXT, tamanho: { type: T.INTEGER, defaultValue: 0 }, situacao: { type: T.TEXT, defaultValue: "esperando" },
  guardarAte: T.DATE, // só depois da saída: até quando o documento fica
}, { tableName: "arquivos" });
