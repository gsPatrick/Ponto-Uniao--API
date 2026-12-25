import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** A pessoa na Comunidade. `id` é o que os outros veem: o da conta nunca sai. Só aparece o que está ligado em `mostra`. */
export const ComunidadePerfil = sequelize.define("ComunidadePerfil", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, nome: T.TEXT, lugar: { type: T.TEXT, defaultValue: "" }, apresentacao: { type: T.TEXT, defaultValue: "" }, mostra: T.JSONB,
  situacao: { type: T.TEXT, defaultValue: "ativo" }, motivo: { type: T.TEXT, defaultValue: "" }, conteudoVersao: T.INTEGER, vistoEm: { type: T.DATE, defaultValue: T.NOW },
}, { tableName: "comunidade_perfis" });
