import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Chave pública de um aparelho (Face ID, Touch ID, digital). Nenhum dado do corpo passa por aqui. */
export const ChaveAcesso = sequelize.define("ChaveAcesso", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, credencial: T.TEXT, chavePublica: T.BLOB, contador: { type: T.BIGINT, defaultValue: 0 },
  transportes: { type: T.JSONB, defaultValue: [] }, nome: T.TEXT, sincronizada: { type: T.BOOLEAN, defaultValue: false }, usadaEm: T.DATE,
}, { tableName: "chaves_acesso" });
