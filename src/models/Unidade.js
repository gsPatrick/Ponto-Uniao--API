import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Unidade = sequelize.define("Unidade", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  empresaId: T.UUID, nome: T.TEXT, cep: T.TEXT, endereco: T.TEXT, chegada: T.TEXT,
  latitude: T.DOUBLE, longitude: T.DOUBLE, fuso: { type: T.TEXT, defaultValue: "America/Sao_Paulo" }, removidaEm: T.DATE,
}, { tableName: "unidades" });
