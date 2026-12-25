import { DataTypes as T } from "sequelize";
import { sequelize } from "../config/database.js";

export const Empresa = sequelize.define("Empresa", {
  id: { type: T.UUID, primaryKey: true, defaultValue: T.UUIDV4 },
  nome: T.TEXT, razao: T.TEXT, cnpj: T.TEXT, telefone: T.TEXT, email: T.TEXT, segmento: T.TEXT, sobre: T.TEXT,
  desde: T.DATEONLY, procuracao: T.BOOLEAN,
  situacao: { type: T.TEXT, defaultValue: "ativa" }, motivo: { type: T.TEXT, defaultValue: "" },
  // Só na bloqueada: "divida" sai ao pagar; "equipe", ou sem valor, só a equipe tira.
  bloqueioOrigem: T.TEXT,
  // O texto que a empresa lê é o do dia em que o bloqueio nasceu.
  bloqueioVersao: T.INTEGER,
  // Só na desativada: o motivo do bloqueio que volta ao reativar. `motivo` passa a ser o da desativação.
  bloqueioMotivo: { type: T.TEXT, defaultValue: "" },
  emailFatura: T.TEXT, pagamento: T.TEXT, pedido: T.TEXT, limiteCentavos: { type: T.BIGINT, defaultValue: 0 },
  separar: { type: T.BOOLEAN, defaultValue: false }, autoHoras: { type: T.TEXT, defaultValue: "nunca" }, modo: { type: T.TEXT, defaultValue: "fatura" },
  encerramentoPedidoEm: T.DATE, encerradaEm: T.DATE,
}, { tableName: "empresas" });
