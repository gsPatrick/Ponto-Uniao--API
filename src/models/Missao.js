import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Missao = sequelize.define("Missao", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  empresaId: T.UUID, unidadeId: T.UUID, funcao: T.TEXT, dia: T.DATEONLY, inicioMin: T.INTEGER, duracaoMin: T.INTEGER, inicioEm: T.DATE, fimEm: T.DATE,
  fuso: T.TEXT, vagas: T.INTEGER, valorHoraCentavos: T.INTEGER, valorBaseCentavos: T.INTEGER, taxaPct: T.DOUBLE, adicional: T.INTEGER, notas: T.TEXT, endereco: T.TEXT, latitude: T.DOUBLE,
  longitude: T.DOUBLE, exige: T.JSONB, oferece: T.JSONB, codigoCifrado: T.BLOB, lote: T.UUID, publicadaPor: T.UUID, publicadaPorNome: T.TEXT,
  pagaAntes: T.BOOLEAN, modo: { type: T.TEXT, defaultValue: "manual" }, sobraEm: T.DATE, canceladaEm: T.DATE, canceladaMotivo: { type: T.TEXT, defaultValue: "" }, regraVersao: T.INTEGER, conteudoVersao: T.INTEGER,
}, { tableName: "missoes" });
