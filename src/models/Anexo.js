import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Arquivo de uma conversa. Sem pedido: a pessoa escolheu e ainda não enviou. */
export const Anexo = sequelize.define("Anexo", {
  arquivoId: { type: T.UUID, primaryKey: true }, pedidoId: T.UUID, mensagemId: T.UUID, nome: T.TEXT, ordem: { type: T.INTEGER, defaultValue: 0 },
}, { tableName: "anexos" });
