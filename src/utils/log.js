import pino from "pino";
import { env } from "../config/env.js";

const ESCONDER = ["senha", "code", "cpf", "cookie", "authorization", "clientSecret", "certificado", "senhaCertificado", "segredoDoAviso", "valoresCifrados", "access_token", "pfx", "passphrase"];
/** Nada pessoal no log: nem corpo de pedido, nem cabeçalho, nem e-mail. */
export const log = pino({ level: env.LOG_NIVEL, base: null, redact: ESCONDER.flatMap((k) => [k, `*.${k}`]) });
