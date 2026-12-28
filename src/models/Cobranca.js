import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** De uma fatura ou de uma recarga de saldo (`unidadeId`), nunca das duas. */
export const Cobranca = sequelize.define("Cobranca", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  empresaId: T.UUID, faturaId: T.UUID, unidadeId: T.UUID, metodo: T.TEXT, centavos: T.BIGINT, codigo: T.TEXT, situacao: T.TEXT, idExterno: T.TEXT,
  modo: { type: T.TEXT, defaultValue: "manual" }, provedor: T.TEXT, credencialId: T.UUID,
  venceEm: T.DATE, pagaEm: T.DATE, pedidaPor: T.UUID, pedidaPorNome: T.TEXT,
  informadaEm: T.DATE, codigoPix: T.TEXT, recebidoCentavos: T.BIGINT, conferidaEm: T.DATE, conferidaPor: T.UUID, regraVersao: T.INTEGER, conteudoVersao: T.INTEGER, minimoCentavos: T.BIGINT, receber: T.JSONB, motivo: { type: T.TEXT, allowNull: false, defaultValue: "" }, informadaPor: { type: T.TEXT, allowNull: false, defaultValue: "" },
}, { tableName: "cobrancas" });
