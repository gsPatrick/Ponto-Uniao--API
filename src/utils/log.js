import pino from "pino";
import { env } from "../config/env.js";

/** Nada pessoal no log: nem corpo de pedido, nem cabeçalho, nem e-mail. */
export const log = pino({ level: env.LOG_NIVEL, base: null, redact: ["senha", "code", "cpf", "cookie", "authorization"] });
