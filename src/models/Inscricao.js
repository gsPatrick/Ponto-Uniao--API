import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Aparelho que recebe avisos. Some junto com a sessão. */
export const Inscricao = sequelize.define("Inscricao", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, sessaoId: T.UUID, endpoint: T.TEXT, p256dh: T.TEXT, auth: T.TEXT,
}, { tableName: "inscricoes" });
