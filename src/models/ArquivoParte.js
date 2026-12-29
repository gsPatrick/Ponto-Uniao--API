import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Um pedaço de arquivo grande. O `id` é o nome do conteúdo no armazenamento. */
export const ArquivoParte = sequelize.define("ArquivoParte", {
  id: { type: T.UUID, primaryKey: true }, arquivoId: T.UUID, n: T.INTEGER, tamanho: T.INTEGER,
}, { tableName: "arquivos_partes", timestamps: false });
