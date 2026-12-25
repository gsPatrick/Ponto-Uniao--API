/** Conexão própria com o Postgres, fora do grupo do Sequelize: LISTEN e travas valem enquanto ela estiver aberta. */
import pg from "pg";
import { env } from "../../config/env.js";
import { log } from "../../utils/log.js";

const VOLTA_MS = [500, 1000, 2000, 5000, 10000];

export async function conectar() {
  const c = new pg.Client({ connectionString: env.DATABASE_URL, keepAlive: true, connectionTimeoutMillis: 10000, ...(env.DATABASE_SSL === "sim" && { ssl: { rejectUnauthorized: true } }) });
  c.on("error", (e) => log.warn({ motivo: e.message }, "conexão direta com o banco caiu"));
  await c.connect();
  return c;
}

/** Ouve um canal e volta sozinho se a conexão cair. `aoVoltar` avisa que mensagens podem ter se perdido. Devolve quem para. */
export async function escutar(canal, aoReceber, aoVoltar) {
  let conexao, espera, parado = false, tentativa = 0;
  const abrir = async () => {
    const c = await conectar();
    if (parado) return c.end();
    conexao = c;
    c.on("notification", (n) => aoReceber(n.payload));
    c.once("end", () => { if (conexao === c) voltar(); });
    try { await c.query(`LISTEN ${pg.escapeIdentifier(canal)}`); } catch (e) { conexao = null; await c.end().catch(() => {}); throw e; }
    tentativa = 0;
  };
  const voltar = () => {
    if (parado) return;
    espera = setTimeout(() => abrir().then(() => parado || aoVoltar(), voltar), VOLTA_MS[Math.min(tentativa++, VOLTA_MS.length - 1)]);
  };
  await abrir();
  return async () => { parado = true; clearTimeout(espera); const c = conexao; conexao = null; await c?.end().catch(() => {}); };
}
