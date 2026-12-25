import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** O Pix da comissão do Ponto União, do gateway para a conta dele. Um por semana. */
export const Comissao = sequelize.define("Comissao", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 }, credencialId: T.UUID, semana: T.DATEONLY, centavos: T.BIGINT,
  situacao: { type: T.TEXT, defaultValue: "enviando" }, idExterno: T.TEXT, motivo: { type: T.TEXT, defaultValue: "" }, tentadoEm: T.DATE, pagoEm: T.DATE,
}, { tableName: "comissoes" });
