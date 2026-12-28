import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Autonomo = sequelize.define("Autonomo", {
  contaId: { type: T.UUID, primaryKey: true },
  nome: T.TEXT, apelido: T.TEXT, bio: T.TEXT, experiencias: { type: T.JSONB, defaultValue: [] }, transporte: T.TEXT,
  cep: { type: T.TEXT, defaultValue: "" }, endereco: T.TEXT, enderecoPartes: { type: T.JSONB, defaultValue: {} }, latitude: T.DOUBLE, longitude: T.DOUBLE,
  contatoNome: T.TEXT, contatoTelefone: T.TEXT, pixTipo: T.TEXT, pixCifrado: T.BLOB,
  pixTrocadoEm: T.DATE, pixTrocadoPor: T.TEXT, pixAnterior: T.TEXT, // a última troca: quando, "pessoa" ou "equipe", e a chave de antes, escondida
  camisetaEm: T.DATE, // quando a equipe marcou que a pessoa recebeu a camiseta
}, { tableName: "autonomos" });
