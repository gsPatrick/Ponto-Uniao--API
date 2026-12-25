import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Aceite = sequelize.define("Aceite", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, versao: T.TEXT, documentos: T.JSONB, ip: T.TEXT, conteudoVersao: T.INTEGER,
}, { tableName: "aceites" });
