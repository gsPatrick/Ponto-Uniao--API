import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** `valoresCifrados` nunca vem sem pedir: só quem vai falar com o gateway usa o escopo `comValores`. */
export const CredencialGateway = sequelize.define("CredencialGateway", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  provedor: T.TEXT, ambiente: T.TEXT, situacao: { type: T.TEXT, defaultValue: "rascunho" }, valoresCifrados: T.BLOB, finais: T.JSONB, contaIndice: T.TEXT, reservaCentavos: { type: T.BIGINT, defaultValue: 0 },
  certificadoDe: T.DATE, certificadoAte: T.DATE, avisadoDias: T.INTEGER, testadaEm: T.DATE, testeOk: T.BOOLEAN, teste: T.JSONB,
  criadaPor: T.UUID, ativadaEm: T.DATE, avisoEm: T.DATE, conferidaEm: T.DATE, conferenciaFalta: T.BIGINT,
  saidaParadaEm: T.DATE, saidaMotivo: { type: T.TEXT, defaultValue: "" }, saidaTentaEm: T.DATE, saidaRecusou: T.UUID, antigaAte: T.DATE, desligadaEm: T.DATE, motivo: { type: T.TEXT, defaultValue: "" },
}, { tableName: "credenciais_gateway", defaultScope: { attributes: { exclude: ["valoresCifrados"] } }, scopes: { comValores: {} } });
