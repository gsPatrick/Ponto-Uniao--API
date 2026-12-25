import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Um código por conta e por uso: pedir outro apaga o anterior. */
export const Codigo = sequelize.define("Codigo", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, uso: T.TEXT, codigoHash: T.TEXT, novoValor: T.TEXT,
  tentativas: { type: T.INTEGER, defaultValue: 0 }, venceEm: T.DATE, usadoEm: T.DATE,
  pedidoHash: T.TEXT, permissaoHash: T.TEXT, permissaoVenceEm: T.DATE,
}, { tableName: "codigos" });
