/** Dia comum, pico, resistência e volume: as telas que mais abrem, na proporção em que abrem. */
import { medir, soltar } from "../cliente.js";
import { semearExtremo } from "../semear.js";

const VAGAS = "SELECT id FROM missoes WHERE dia > current_date ORDER BY id";
export async function usar({ pedir, c, tamanho }, ritmo) {
  const { rows } = await c.query(VAGAS);
  return soltar(ritmo, (n, hora) => {
    const eu = 1 + (n * 7919) % tamanho.pessoas, loja = 1 + (n * 104729) % tamanho.lojas, vez = n % 20;
    if (vez < 12) return pedir("autonomo", eu, "GET", "/v1/autonomo/base", undefined, hora, false);
    if (vez < 14) return pedir("autonomo", eu, "GET", "/v1/autonomo/ganhos", undefined, hora, false);
    if (vez < 17) return pedir("gestor", loja, "GET", "/v1/empresa/base", undefined, hora, false);
    if (vez < 18) return pedir("gestor", loja, "GET", "/v1/empresa/saldo", undefined, hora, false);
    return pedir("autonomo", eu, "POST", `/v1/missoes/${rows[(n * 31) % rows.length].id}/reserva`, undefined, hora, false);
  });
}
export const diaComum = async (x, ritmo) => ({ ...medir(await usar(x, ritmo)) });
export async function resistencia(x, ritmo) {
  // A cada minuto, em MB: subir e parar é aquecimento; subir sempre é vazamento. A meta continua valendo do começo ao fim.
  const antes = await x.memoria(), porMinuto = [antes], relogio = setInterval(async () => { porMinuto.push(await x.memoria()); }, 6e4);
  const rs = await usar(x, ritmo).finally(() => clearInterval(relogio)), terco = Math.floor(rs.length / 3), depois = await x.memoria();
  const [comeco, fim] = [medir(rs.slice(0, terco)), medir(rs.slice(-terco))];
  return { ...medir(rs), piora: fim.p95 / Math.max(1, comeco.p95), memoria: depois / antes, memoriaMB: [...porMinuto, depois].map((kb) => Math.round(kb / 1024)) };
}
/** Quem mais tem história: a rede grande e a pessoa com mais missões, uma tela por vez. */
export async function volume({ pedir, c }, { voltas }) {
  const { rows: [p] } = await c.query("SELECT substring(k.email from '\\d+')::int AS n FROM participacoes x JOIN contas k ON k.id = x.conta_id GROUP BY k.email ORDER BY count(*) DESC, k.email LIMIT 1");
  const telas = [["gestor", 1, "/v1/empresa/base"], ["gestor", 1, "/v1/empresa/saldo"], ["autonomo", p.n, "/v1/autonomo/base"], ["autonomo", p.n, "/v1/autonomo/ganhos"], ["autonomo", p.n, "/v1/autonomo/ganhos/extrato"]], rs = [];
  for (let i = 0; i < voltas; i++) for (const [tipo, n, caminho] of telas) rs.push(await pedir(tipo, n, "GET", caminho));
  const recusas = rs.filter((r) => r.status !== 200).map((r) => `${r.caminho} respondeu ${r.status}`);
  return { ...medir(rs), falhas: [...new Set(recusas)] };
}
/** Uma empresa com tudo no limite, e quem mais trabalha nela. O primeiro pedido de cada tela só esquenta. */
export async function volumeExtremo({ pedir, c }, { voltas }) {
  await semearExtremo(c);
  const rs = [];
  for (let i = 0; i <= voltas; i++) for (const [tipo, area] of [["gestor", "empresa"], ["autonomo", "autonomo"]]) { const r = await pedir(tipo, tipo === "gestor" ? "extremo" : "rede", "GET", `/v1/${area}/base`); if (i) rs.push(r); }
  return { ...medir(rs), falhas: [...new Set(rs.filter((r) => r.status !== 200).map((r) => `${r.caminho} respondeu ${r.status}`))] };
}

/** Muita gente de uma vez só. O 503 com hora para voltar é o certo aqui; o que não pode é ficar sem resposta nem a API cair. */
export async function avalanche(x, ritmo) {
  const rs = await usar(x, ritmo), m = medir(rs), mudas = rs.filter((r) => !r.status).length, estouros = rs.filter((r) => r.status >= 500 && r.status !== 503).length;
  const depois = medir(await Promise.all(Array.from({ length: 10 }, (_, i) => x.pedir("autonomo", i + 1, "GET", "/v1/autonomo/base"))));
  return { ...m, erros: 0, atendidos: rs.filter((r) => r.status && r.status < 500).length, depois: depois.p95, falhas: [...(mudas ? [`${mudas} sem resposta`] : []), ...(estouros ? [`${estouros} erros 5xx`] : []), ...(depois.p95 > 2000 || depois.erros ? ["não voltou ao normal depois"] : [])] };
}
