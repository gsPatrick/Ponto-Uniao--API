import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Um Pix para a pessoa: o da semana ou um adiantado. */
export const Repasse = sequelize.define("Repasse", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, dia: T.DATEONLY, tipo: T.TEXT, centavos: T.BIGINT, taxaCentavos: T.BIGINT, situacao: T.TEXT, motivo: T.TEXT, idExterno: T.TEXT,
  chaveMascarada: T.TEXT, semana: T.DATEONLY, pagoEm: T.DATE, previstoEm: T.DATE, regraVersao: T.INTEGER, conteudoVersao: T.INTEGER,
  modo: { type: T.TEXT, defaultValue: "manual" }, provedor: T.TEXT, credencialId: T.UUID,
  tentadoEm: T.DATE, recusadoEm: T.DATE, esperaMotivo: T.TEXT, esperaDesde: T.DATE, chaveConferidaEm: T.DATE,
  fimAFim: T.TEXT, devolvidoCentavos: { type: T.BIGINT, defaultValue: 0 }, repartidoCentavos: { type: T.BIGINT, defaultValue: 0 }, taxaVoltouCentavos: { type: T.BIGINT, defaultValue: 0 }, itensEnviados: T.JSONB, devolvidoEm: T.DATE, devolucaoVistaEm: T.DATE, devolucaoAConferirEm: T.DATE,
}, { tableName: "repasses" });
