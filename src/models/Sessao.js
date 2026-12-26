import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** `tipo` é a área em que ela foi aberta. `preferencias` são as escolhas que valem só neste aparelho. */
export const Sessao = sequelize.define("Sessao", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, tipo: T.TEXT, tokenHash: T.TEXT, aparelho: T.TEXT, navegador: T.TEXT, sistema: T.TEXT, ip: T.TEXT,
  preferencias: { type: T.JSONB, defaultValue: {} }, ultimoAcesso: T.DATE, encerradaEm: T.DATE,
}, { tableName: "sessoes" });
