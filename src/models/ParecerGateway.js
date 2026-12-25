import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** O que o advogado, o contador e o gateway disseram. Só entra linha nova: vale a última de cada um. */
export const ParecerGateway = sequelize.define("ParecerGateway", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 }, quem: T.TEXT, ok: T.BOOLEAN, dia: T.DATEONLY, nota: T.TEXT, por: T.UUID,
}, { tableName: "gateway_pareceres", updatedAt: false });
