import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Documento = sequelize.define("Documento", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, tipo: T.TEXT, arquivoId: T.UUID, situacao: T.TEXT, pedido: T.BOOLEAN, motivo: T.TEXT, ate: T.DATEONLY, enviadoEm: T.DATE,
  decididoPor: T.UUID,
}, { tableName: "documentos" });
