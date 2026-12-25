import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Um documento pedido a todo mundo que já foi aprovado e ainda não o tem. `pedidos`: quantas pessoas ou empresas receberam. */
export const DocumentoParaTodos = sequelize.define("DocumentoParaTodos", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  area: T.TEXT, tipo: T.TEXT, motivo: T.TEXT, ate: T.DATEONLY, conteudoVersao: T.INTEGER, pedidos: { type: T.INTEGER, defaultValue: 0 }, por: T.UUID, terminadoEm: T.DATE,
}, { tableName: "documentos_para_todos" });
