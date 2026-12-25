/** npm run smoke:test   Confere se uma API já no ar responde. Não grava nada. */
import { env } from "../src/config/env.js";
const base = process.argv[2] || `http://localhost:${env.PORT}${env.APP_API_PREFIX}`;
const casos = [
  ["/v1/ping", 200], ["/health", 200], ["/v1/acesso/eu", 401], ["/v1/cadastro", 401], ["/v1/equipe/cadastros", 401], ["/v1/cep/123", 400], ["/v1/nada", 404],
];
let falhas = 0;
for (const [rota, espera] of casos) {
  const status = await fetch(base + rota, { signal: AbortSignal.timeout(5000) }).then((r) => r.status, (e) => e.cause?.code || e.message);
  if (status !== espera) falhas++;
  console.log(status === espera ? "ok   " : "FALHA", rota, status);
}
process.exitCode = falhas ? 1 : 0;
