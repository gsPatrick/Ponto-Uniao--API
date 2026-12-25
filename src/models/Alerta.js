import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/**
 * A equipe desconfiou de um arquivo. `empresaId`: a suspeita é em documento de empresa, e `contaId` é quem enviou.
 * `trava`: fecha reservas novas da conta toda, ou publicações novas da empresa toda, pela regra que valia ao marcar. `nota` nunca sai da equipe.
 */
export const Alerta = sequelize.define("Alerta", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, conteudoVersao: T.INTEGER, empresaId: T.UUID, origem: T.TEXT, alvo: T.UUID, doc: { type: T.TEXT, defaultValue: "" }, recusa: T.TEXT, nota: T.TEXT, situacao: { type: T.TEXT, defaultValue: "aberto" },
  trava: T.BOOLEAN, regraVersao: T.INTEGER, abertoPor: T.UUID, abertoEm: T.DATE, decididoPor: T.UUID, decididoEm: T.DATE, decisaoNota: { type: T.TEXT, defaultValue: "" },
}, { tableName: "alertas" });
