import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Conta = sequelize.define("Conta", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  tipo: T.TEXT, email: T.TEXT, senhaHash: T.TEXT, emailConfirmadoEm: T.DATE,
  cpfCifrado: T.BLOB, cpfIndice: T.TEXT, celular: { type: T.TEXT, defaultValue: "" },
  situacao: { type: T.TEXT, defaultValue: "ativa" }, motivo: { type: T.TEXT, defaultValue: "" },
  donoEquipe: { type: T.BOOLEAN, defaultValue: false },
  duasEtapas: { type: T.BOOLEAN, defaultValue: false },
  preferencias: { type: T.JSONB, defaultValue: {} },
  exclusaoPedidaEm: T.DATE, excluidaEm: T.DATE,
}, { tableName: "contas" });
