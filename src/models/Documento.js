import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Documento = sequelize.define("Documento", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, conteudoVersao: T.INTEGER, tipo: T.TEXT, arquivoId: T.UUID, situacao: T.TEXT, pedido: T.BOOLEAN, motivo: T.TEXT, ate: T.DATEONLY, enviadoEm: T.DATE,
  decididoPor: T.UUID, aprovadoEm: T.DATE,
  /** Arquivos que já valiam antes do envio em análise. */
  anteriores: { type: T.ARRAY(T.UUID), defaultValue: [] },
}, { tableName: "documentos" });
