import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** O lugar da pessoa na turma. `Inscricao` é outra coisa: o aparelho que recebe avisos. */
export const TurmaInscricao = sequelize.define("TurmaInscricao", {
  turmaId: { type: T.UUID, primaryKey: true }, contaId: { type: T.UUID, primaryKey: true },
  // saida: "pessoa", "conta-desativada" ou "exclusao". Vazia enquanto está na turma.
  situacao: { type: T.TEXT, defaultValue: "inscrita" }, saida: { type: T.TEXT, defaultValue: "" }, inscritaEm: T.DATE, canceladaEm: T.DATE, marcadaEm: T.DATE, marcadaPor: T.UUID, regraVersao: T.INTEGER,
}, { tableName: "turma_inscricoes" });
