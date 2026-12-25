import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";

export const consultar = (sql, replacements, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
