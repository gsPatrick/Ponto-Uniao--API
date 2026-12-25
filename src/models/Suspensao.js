import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Suspensao = sequelize.define("Suspensao", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, participacaoId: T.UUID, desde: T.DATEONLY, ate: T.DATEONLY, justificativa: T.JSONB, recusada: T.JSONB, encerradaEm: T.DATE, encerradaMotivo: T.TEXT,
}, { tableName: "suspensoes" });
