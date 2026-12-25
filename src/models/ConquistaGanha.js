import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Quem já tinha a conquista quando a meta subiu. Só entra linha nessa hora: quem está na meta de hoje é contado na leitura. */
export const ConquistaGanha = sequelize.define("ConquistaGanha", {
  contaId: { type: T.UUID, primaryKey: true }, conquista: { type: T.TEXT, primaryKey: true }, regraVersao: T.INTEGER, em: T.DATE,
}, { tableName: "conquistas_ganhas", timestamps: false });
