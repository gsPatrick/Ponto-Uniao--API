import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Retencao = sequelize.define("Retencao", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  ganhoId: T.UUID, motivo: T.TEXT, situacao: T.TEXT, texto: T.TEXT, resolvidaEm: T.DATE, por: T.UUID,
}, { tableName: "retencoes" });
