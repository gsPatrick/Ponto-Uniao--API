import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Sem `contaId`, o convite ainda não foi aceito. */
export const Gestor = sequelize.define("Gestor", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  empresaId: T.UUID, contaId: T.UUID, unidadeId: T.UUID, nome: T.TEXT, email: T.TEXT, papel: T.TEXT,
  conviteHash: T.TEXT, conviteVenceEm: T.DATE, aceitoEm: T.DATE, removidoEm: T.DATE,
}, { tableName: "gestores" });
