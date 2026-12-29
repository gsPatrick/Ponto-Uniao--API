import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pathToFileURL } from "node:url";
import { sequelize } from "./src/config/database.js";
import { env } from "./src/config/env.js";
import { pararEventos } from "./src/features/eventos/eventos.service.js";
import { erro, semRota } from "./src/middlewares/erro.js";
import { origem } from "./src/middlewares/origem.js";
import { vez } from "./src/middlewares/vez.js";
import { regrasEmDia } from "./src/middlewares/regras-em-dia.js";
import { conferirEmail, fecharEmail } from "./src/providers/email/index.js";
import { iniciarFila, pararFila } from "./src/queues/index.js";
import routes from "./src/routes/index.js";
import { log } from "./src/utils/log.js";

/** O banco assina os bytes que mandou; refazer o JSON mudaria a assinatura. */
const guardarBruto = (req, res, bytes) => { if (/\/pagamentos\/aviso(\/|$)/.test(req.originalUrl)) req.bruto = bytes; };
/** O texto de todas as aulas vai junto ao salvar os cursos. O resto da API continua com o limite pequeno. */
const json = express.json({ limit: "200kb", verify: guardarBruto }), jsonDosCursos = express.json({ limit: "4mb" }), DOS_CURSOS = /\/v1\/equipe\/conteudos\/cursos(\/|\?|$)/;
export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", env.PROXIES);
app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
app.use(cors({ origin: env.WEB_ORIGENS, credentials: true, exposedHeaders: ["Retry-After", "ETag"], maxAge: 600 }));
app.use(origem, compression(), cookieParser(), (req, res, next) => (DOS_CURSOS.test(req.originalUrl) ? jsonDosCursos : json)(req, res, next));
app.use(env.APP_API_PREFIX, (req, res, next) => { res.set("Cache-Control", "private, no-cache"); next(); }, vez, regrasEmDia, routes);
app.use(semRota, erro);

// Os testes importam `app` sem abrir a porta.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const servidor = app.listen(env.PORT, () => log.info(`API no ar em http://localhost:${env.PORT}${env.APP_API_PREFIX}/v1`));
  if (env.TAREFAS_NA_API === "sim") iniciarFila();
  conferirEmail().catch((e) => log.error({ codigo: e.code }, "o servidor de e-mail recusou a conexão: confira SMTP_* no .env"));
  // As telas abertas seguram a conexão: sem soltar primeiro, o servidor nunca fecharia.
  const parar = async () => {
    await Promise.allSettled([pararEventos(), pararFila()]);
    fecharEmail();
    servidor.close(() => sequelize.close().finally(() => process.exit(0)));
  };
  process.on("SIGTERM", parar).on("SIGINT", parar);
}
