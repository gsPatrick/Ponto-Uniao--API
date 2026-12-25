import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Carteira = sequelize.define("Carteira", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, conteudoVersao: T.INTEGER, arquivoId: T.UUID, funcoes: T.JSONB, aceitas: { type: T.JSONB, defaultValue: [] }, situacao: T.TEXT, recusa: { type: T.TEXT, defaultValue: "" }, motivo: { type: T.TEXT, defaultValue: "" },
  ate: T.DATEONLY, enviadaEm: T.DATE, decididaEm: T.DATE, decididaPor: T.UUID,
}, { tableName: "carteiras" });
