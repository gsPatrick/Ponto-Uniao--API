import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Dica enviada por uma pessoa. Só aparece aos outros depois de publicada. */
export const Dica = sequelize.define("Dica", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, assunto: T.TEXT, texto: T.TEXT, situacao: T.TEXT, motivo: { type: T.TEXT, defaultValue: "" },
}, { tableName: "dicas" });
