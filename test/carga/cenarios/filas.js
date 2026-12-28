/** A fila cheia: um aviso para todo mundo, e e-mails atrasados, com as pessoas usando a API. Nada sai do computador: ENVIO_FINGIDO_MS. */
import { randomBytes } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { cifrarTexto } from "../../../src/utils/cripto.js";
import { medir } from "../cliente.js";
import { semearAparelhos } from "../semear.js";
import { usar } from "./uso.js";

const FALTA = "SELECT (SELECT count(*) FROM eventos WHERE distribuido_em IS NULL)::int + (SELECT count(*) FROM entregas WHERE situacao = 'esperando')::int AS n";
export async function avisoParaTodos(x, { porSegundo, avisos, emails }) {
  const { c, pedir } = x; await semearAparelhos(c);
  const marca = randomBytes(4).toString("hex"), comeco = performance.now(), cifrado = cifrarTexto(JSON.stringify({ para: "alguem@exemplo.com", dados: {} }));
  await c.query("INSERT INTO emails (id, modelo, conteudo_cifrado, situacao, tentativas, proxima_em, vence_em) SELECT gen_random_uuid(), 'senha-mudou', $1, 'esperando', 0, now(), now() + interval '1 day' FROM generate_series(1, $2::int)", [cifrado, emails]);
  await c.query("INSERT INTO eventos (id, conta_id, tipo, titulo, texto, chave, em) SELECT gen_random_uuid(), a.conta_id, 'evento', 'Aviso ' || i, 'Confira as novidades.', $1 || i || a.conta_id, now() FROM autonomos a, generate_series(1, $2::int) i", [marca, avisos]);
  let acabou = null; const vigia = (async () => { for (const fim = Date.now() + 9e5; Date.now() < fim;) { if (!(await c.query(FALTA)).rows[0].n) { acabou = performance.now() - comeco; return; } await esperar(500); } })();
  // Alguém pede o código para entrar com a fila cheia.
  await esperar(3000);
  const pediu = performance.now(); let codigo = null; const r = await pedir("autonomo", 1, "POST", "/v1/acesso/codigo", { email: "pessoa1@exemplo.com", uso: "senha" });
  for (const fim = Date.now() + 12e4; codigo === null && Date.now() < fim;) { const { rows } = await c.query("SELECT 1 FROM emails WHERE modelo = 'codigo-senha' AND situacao = 'enviado'"); if (rows.length) codigo = Math.round(performance.now() - pediu); else await esperar(50); }
  const rs = await usar(x, { porSegundo, segundos: 40 }); await vigia;
  const { rows: [t] } = await c.query("SELECT count(*)::int AS entregas, count(*) FILTER (WHERE situacao = 'enviada')::int AS enviadas FROM entregas e JOIN eventos v ON v.id = e.evento_id WHERE v.chave LIKE $1 || '%'", [marca]);
  return { ...medir(rs), ...t, codigo: codigo ?? Infinity, filaSegundos: acabou && Math.round(acabou / 1000), porMinuto: acabou && Math.round(t.entregas / (acabou / 6e4)),
    falhas: [...(acabou ? [] : ["a fila não esvaziou em 15 minutos"]), ...(r.status >= 400 ? [`o pedido do código respondeu ${r.status}`] : []), ...(t.enviadas === t.entregas ? [] : [`${t.entregas - t.enviadas} avisos não saíram`])] };
}
