import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const FaturaItem = sequelize.define("FaturaItem", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  faturaId: T.UUID, participacaoId: T.UUID, missaoId: T.UUID, minutos: T.INTEGER, centavos: T.BIGINT, texto: T.TEXT,
}, { tableName: "fatura_itens" });
