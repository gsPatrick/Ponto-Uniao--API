import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Conteudo = sequelize.define("Conteudo", {
  chave: { type: T.TEXT, primaryKey: true }, valor: T.JSONB, por: T.UUID,
}, { tableName: "conteudos" });
