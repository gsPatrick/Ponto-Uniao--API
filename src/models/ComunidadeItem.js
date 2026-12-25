import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Publicação, ou comentário quando tem `paiId`. `motivo` é da equipe, e quem escreveu lê. */
export const ComunidadeItem = sequelize.define("ComunidadeItem", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, paiId: T.UUID, assunto: { type: T.TEXT, defaultValue: "" }, texto: T.TEXT, arquivoId: T.UUID, situacao: T.TEXT, motivo: { type: T.TEXT, defaultValue: "" }, publicadoEm: T.DATE, conteudoVersao: T.INTEGER,
}, { tableName: "comunidade_itens" });
