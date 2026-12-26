import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";
import { instante } from "../utils/tempo.js";

/** Quem vale é `inicioEm` e `fimEm`. `desde` e `ate` são os dias deles, para mostrar. */
export const Suspensao = sequelize.define("Suspensao", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, participacaoId: T.UUID, desde: T.DATEONLY, ate: T.DATEONLY, inicioEm: T.DATE, fimEm: T.DATE, motivo: { type: T.TEXT, defaultValue: "falta" },
  justificativa: T.JSONB, justificadaEm: T.DATE, recusada: T.JSONB, encerradaEm: T.DATE, encerradaMotivo: T.TEXT, regraVersao: T.INTEGER,
}, { tableName: "suspensoes", hooks: { beforeValidate(s) { if (s.desde) s.inicioEm ??= instante(s.desde, 0); if (s.ate) s.fimEm ??= instante(s.ate, 0); } } });
