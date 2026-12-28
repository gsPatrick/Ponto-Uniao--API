/** Só as tarefas automáticas, sem abrir porta: `npm run fila`. Use com TAREFAS_NA_API=nao na API, para um envio grande não disputar o processador com quem está na tela. */
import { sequelize } from "./src/config/database.js";
import { conferirEmail, fecharEmail } from "./src/providers/email/index.js";
import { iniciarFila, pararFila } from "./src/queues/index.js";
import { log } from "./src/utils/log.js";

iniciarFila();
log.info("Fila no ar");
conferirEmail().catch((e) => log.error({ codigo: e.code }, "o servidor de e-mail recusou a conexão: confira SMTP_* no .env"));
const parar = async () => { await pararFila().catch(() => {}); fecharEmail(); await sequelize.close(); process.exit(0); };
process.on("SIGTERM", parar).on("SIGINT", parar);
