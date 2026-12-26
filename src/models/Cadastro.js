import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";
import { cifrarTexto, decifrarTexto } from "../utils/cripto.js";

/** Rascunho do cadastro completo. Tudo o que a pessoa digita fica cifrado. */
export const Cadastro = sequelize.define("Cadastro", {
  contaId: { type: T.UUID, primaryKey: true },
  conteudoVersao: T.INTEGER, tipo: T.TEXT, status: { type: T.TEXT, defaultValue: "email" }, max: { type: T.INTEGER, defaultValue: 0 },
  dadosCifrados: T.BLOB,
  dados: {
    type: T.VIRTUAL,
    get() { return JSON.parse(decifrarTexto(this.getDataValue("dadosCifrados")) || "{}"); },
    set(v) { this.setDataValue("dadosCifrados", cifrarTexto(JSON.stringify(v))); },
  },
  cnpj: T.TEXT, motivo: { type: T.TEXT, defaultValue: "" }, corrigir: { type: T.JSONB, defaultValue: [] }, motivos: { type: T.JSONB, defaultValue: {} }, revisao: { type: T.BOOLEAN, defaultValue: false },
  enviadoEm: T.DATE, revisaoEm: T.DATE, decididoEm: T.DATE, decididoPor: T.UUID,
}, { tableName: "cadastros" });
