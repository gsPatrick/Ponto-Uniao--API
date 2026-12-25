import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** Vai para uma pessoa (`contaId`) ou para quem tem a `permissao` na empresa. `chave` impede repetir. `modelo` e `conteudoVersao`: de que aviso e de que versão veio o texto. */
export const Evento = sequelize.define("Evento", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  contaId: T.UUID, empresaId: T.UUID, unidadeId: T.UUID, permissao: T.TEXT, tipo: T.TEXT, titulo: T.TEXT, texto: T.TEXT,
  missaoId: T.UUID, modelo: T.TEXT, conteudoVersao: T.INTEGER, noSino: { type: T.BOOLEAN, defaultValue: true }, chave: T.TEXT, em: T.DATE, distribuidoEm: T.DATE,
}, { tableName: "eventos", timestamps: false });
