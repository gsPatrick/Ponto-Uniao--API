import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Um e-mail na fila. `conteudoCifrado` guarda destino, modelo e dados, e vira nulo quando o e-mail sai. */
export const Email = sequelize.define("Email", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  modelo: T.TEXT, conteudoCifrado: T.BLOB, situacao: { type: T.TEXT, defaultValue: "esperando" }, tentativas: { type: T.INTEGER, defaultValue: 0 }, prioridade: { type: T.INTEGER, defaultValue: 5 },
  proximaEm: T.DATE, conteudoVersao: T.INTEGER, venceEm: T.DATE, erro: { type: T.TEXT, defaultValue: "" },
}, { tableName: "emails" });
