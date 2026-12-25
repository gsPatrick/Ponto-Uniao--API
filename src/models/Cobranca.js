import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** De uma fatura ou de uma recarga de saldo (`unidadeId`), nunca das duas. */
export const Cobranca = sequelize.define("Cobranca", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  empresaId: T.UUID, faturaId: T.UUID, unidadeId: T.UUID, metodo: T.TEXT, centavos: T.BIGINT, codigo: T.TEXT, situacao: T.TEXT, idExterno: T.TEXT,
  venceEm: T.DATE, pagaEm: T.DATE, pedidaPor: T.UUID, pedidaPorNome: T.TEXT,
  informadaEm: T.DATE, informadaPor: { type: T.TEXT, allowNull: false, defaultValue: "" },
}, { tableName: "cobrancas" });
