import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

/** notaPessoa é a nota que a loja deu à pessoa; notaLoja, a que a pessoa deu à loja (0 é "agora não"). */
export const Participacao = sequelize.define("Participacao", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  missaoId: T.UUID, contaId: T.UUID, situacao: T.TEXT, antes: T.TEXT, entradaEm: T.DATE, saidaEm: T.DATE, manual: T.BOOLEAN, pelaLoja: T.BOOLEAN,
  horasOkEm: T.DATE, valorCentavos: T.INTEGER, atrasoMin: T.INTEGER, notaPessoa: T.INTEGER, notaPessoaTexto: T.TEXT, notaPessoaEm: T.DATE,
  notaLoja: T.INTEGER, notaLojaTexto: T.TEXT, notaLojaEm: T.DATE, extraMin: T.INTEGER, extraEstado: T.TEXT, negada: T.JSONB, acerto: T.JSONB, faltaEm: T.DATE, regraVersao: T.INTEGER,
}, { tableName: "participacoes" });
