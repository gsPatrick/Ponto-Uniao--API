import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Livro do saldo. O saldo é a soma; o banco não deixa mudar nem apagar. `chave` impede lançar duas vezes. */
export const Movimento = sequelize.define("Movimento", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  unidadeId: T.UUID, tipo: T.TEXT, centavos: T.BIGINT, por: T.TEXT, texto: T.TEXT, detalhe: T.TEXT,
  missaoId: T.UUID, participacaoId: T.UUID, chave: T.TEXT, em: T.DATE, modo: { type: T.TEXT, defaultValue: "manual" },
}, { tableName: "movimentos", timestamps: false });
