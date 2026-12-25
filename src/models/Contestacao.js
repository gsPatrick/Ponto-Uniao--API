import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** De ganho, de fatura ou de nota. */
export const Contestacao = sequelize.define("Contestacao", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  tipo: T.TEXT, contaId: T.UUID, empresaId: T.UUID, ganhoId: T.UUID, faturaId: T.UUID, faturaItemId: T.UUID, participacaoId: T.UUID, motivo: T.TEXT,
  texto: T.TEXT, situacao: T.TEXT, resposta: T.TEXT, creditoCentavos: T.BIGINT, respondidaEm: T.DATE, respondidaPor: T.UUID,
}, { tableName: "contestacoes" });
