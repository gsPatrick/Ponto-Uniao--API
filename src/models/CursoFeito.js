import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** De onde veio: "curso" (aqui no aplicativo), "turma" (presencial, com `turmaId`) "equipe" (confirmado na ficha da pessoa) ou "carteira" (experiência; libera, mas não conta como curso). */
export const CursoFeito = sequelize.define("CursoFeito", {
  contaId: { type: T.UUID, primaryKey: true }, curso: { type: T.TEXT, primaryKey: true }, origem: { type: T.TEXT, defaultValue: "curso" }, turmaId: T.UUID, em: { type: T.DATE, defaultValue: T.NOW },
}, { tableName: "cursos_feitos", timestamps: false });
