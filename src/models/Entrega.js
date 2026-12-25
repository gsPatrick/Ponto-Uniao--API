import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Um evento a caminho do celular ou do e-mail de alguém. */
export const Entrega = sequelize.define("Entrega", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  eventoId: T.UUID, contaId: T.UUID, canal: T.TEXT, situacao: T.TEXT, tentativas: T.INTEGER, proximaEm: T.DATE, erro: T.TEXT, conteudoVersao: T.INTEGER,
}, { tableName: "entregas" });
