import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Turma de curso presencial. Sem `dia`, veio do conteúdo antigo: só mostra `quandoTexto`, e ninguém se inscreve. `mudouEm`: a última troca de dia ou horário. */
export const Turma = sequelize.define("Turma", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  nome: T.TEXT, texto: T.TEXT, curso: { type: T.TEXT, defaultValue: "" }, lugar: T.TEXT, como: T.TEXT, quandoTexto: { type: T.TEXT, defaultValue: "" },
  dia: T.DATEONLY, inicioMin: T.INTEGER, duracaoMin: T.INTEGER, inicioEm: T.DATE, fimEm: T.DATE, mudouEm: T.DATE,
  lugares: T.INTEGER, regraVersao: T.INTEGER, canceladaEm: T.DATE, canceladaMotivo: { type: T.TEXT, defaultValue: "" }, antiga: T.TEXT, criadaPor: T.UUID,
}, { tableName: "turmas" });
