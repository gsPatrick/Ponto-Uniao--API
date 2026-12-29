import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Camiseta = sequelize.define("Camiseta", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, tamanho: T.TEXT, modo: T.TEXT, estado: T.TEXT, arquivoId: T.UUID, valorCentavos: { type: T.INTEGER, defaultValue: 0 }, entregaCentavos: { type: T.INTEGER, defaultValue: 0 }, regraVersao: T.INTEGER, motivo: { type: T.TEXT, defaultValue: "" },
}, { tableName: "camisetas" });
