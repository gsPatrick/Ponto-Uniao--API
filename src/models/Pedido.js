import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Conversa com a equipe: suporte, LGPD, seguro ou revisão de conta. */
export const Pedido = sequelize.define("Pedido", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, conteudoVersao: T.INTEGER, grupo: T.TEXT, tipo: T.TEXT, assunto: T.TEXT, texto: T.TEXT, onde: T.TEXT, dados: T.JSONB, situacao: T.TEXT, esperaDesde: T.DATE, prazo: T.DATEONLY, apagadoEm: T.DATE,
}, { tableName: "pedidos" });
