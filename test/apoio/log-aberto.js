/** Importe primeiro: liga o log no nível mais falador, com o SQL, e guarda tudo o que sai em `escrito`. */
process.env.LOG_NIVEL = "debug";
const { default: pino } = await import("pino"), { log } = await import("../../src/utils/log.js");
export const escrito = [];
log[pino.symbols.streamSym] = { write: (linha) => void escrito.push(String(linha)) };
for (const saida of ["log", "info", "warn", "error", "debug"]) console[saida] = (...tudo) => void escrito.push(tudo.map((x) => (typeof x === "string" ? x : `${x?.stack ?? ""} ${JSON.stringify(x)}`)).join(" "));
