/** Quais anexos saem junto com uma conta ou uma empresa. O dono do pedido manda, e não quem anexou: o da equipe também sai. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";

const buscar = async (onde, replacements, transaction) => (await sequelize.query(`SELECT a.id FROM arquivos a JOIN anexos x ON x.arquivo_id = a.id LEFT JOIN pedidos p ON p.id = x.pedido_id WHERE ${onde}`, { replacements, type: QueryTypes.SELECT, transaction })).map((a) => a.id);
/** `grupos`: só os destes pedidos. O gestor que sai leva os pedidos sobre os dados dele; a conversa com o suporte é da empresa. */
export const anexosDaConta = (contaId, grupos, transaction) => buscar(`(p.conta_id = :contaId ${grupos ? "AND p.grupo IN (:grupos)" : ""}) OR (p.id IS NULL AND a.conta_id = :contaId)`, { contaId, grupos }, transaction);
/** A empresa encerrou: não sobra ninguém para abrir a conversa. */
export const anexosDasContas = async (contaIds, transaction) => (contaIds.length ? buscar("p.conta_id IN (:contaIds)", { contaIds }, transaction) : []);
