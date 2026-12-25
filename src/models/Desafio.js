import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Pergunta que o aparelho assina. Some assim que é usada. */
export const Desafio = sequelize.define("Desafio", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, uso: T.TEXT, desafio: T.TEXT, venceEm: T.DATE,
}, { tableName: "desafios" });
