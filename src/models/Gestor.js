import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Sem `contaId`, o convite ainda não foi aceito. `vinculo`: socio, procurador, convidado ou vazio, quando a equipe ainda precisa dizer (migração 097). */
export const Gestor = sequelize.define("Gestor", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  empresaId: T.UUID, contaId: T.UUID, unidadeId: T.UUID, nome: T.TEXT, email: T.TEXT, papel: T.TEXT, vinculo: { type: T.TEXT, defaultValue: "convidado" },
  conviteHash: T.TEXT, conviteEnvio: T.INTEGER, conviteVenceEm: T.DATE, aceitoEm: T.DATE, removidoEm: T.DATE,
}, { tableName: "gestores" });
