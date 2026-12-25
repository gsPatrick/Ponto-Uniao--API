import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Mensagem = sequelize.define("Mensagem", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  pedidoId: T.UUID, de: T.TEXT, contaId: T.UUID, texto: T.TEXT, automatica: T.BOOLEAN, tipo: { type: T.TEXT, defaultValue: "texto" },
}, { tableName: "mensagens" });
