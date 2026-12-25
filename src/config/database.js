import pg from "pg";
import { Sequelize } from "sequelize";
import { env } from "./env.js";
import { log } from "../utils/log.js";

// bigint chega como texto. Aqui são centavos e contagens, sempre dentro do número seguro do JavaScript.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export const sequelize = new Sequelize(env.DATABASE_URL, {
  dialect: "postgres", dialectModule: pg,
  logging: env.LOG_NIVEL === "debug" ? (sql) => log.debug(sql) : false,
  pool: { max: env.DATABASE_POOL, min: 0, acquire: 15000, idle: 10000 },
  dialectOptions: { ...(env.DATABASE_SSL === "sim" && { ssl: { rejectUnauthorized: true } }), statement_timeout: 15000 },
  define: { underscored: true, timestamps: true, createdAt: "criadoEm", updatedAt: "atualizadoEm", freezeTableName: true },
});
