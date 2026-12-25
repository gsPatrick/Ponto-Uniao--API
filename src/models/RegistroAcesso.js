import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** O mínimo de quem excluiu a conta, sem nome, e-mail, CPF nem o id dela. Ver features/registros-acesso. */
export const RegistroAcesso = sequelize.define("RegistroAcesso", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  referencia: T.TEXT, ip: T.TEXT, entrouEm: T.DATE, ultimoAcesso: T.DATE, guardaMeses: T.INTEGER, // o prazo do dia em que a conta foi excluída
}, { tableName: "registros_acesso", timestamps: false });
