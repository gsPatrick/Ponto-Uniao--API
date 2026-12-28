/** Muita gente com o aplicativo aberto ao mesmo tempo: um canal ao vivo por tela, uso por cima, uma missão disputada e uma publicação no meio. */
import http from "node:http";
import { setTimeout as esperar } from "node:timers/promises";
import { CANAL } from "../../../src/features/avisos/avisar.service.js";
import { medir, segredoDe } from "../cliente.js";
import { usar } from "./uso.js";

function abrirTela(base, i, aoReceber) {
  return new Promise((pronta) => {
    const req = http.get(`${base}/v1/eventos`, { agent: false, headers: { authorization: `Bearer ${segredoDe("autonomo", i)}` } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); pronta({ status: res.statusCode, fechar() {} }); return; }
      let resto = ""; res.on("data", (d) => { resto += d; const partes = resto.split("\n\n"); resto = partes.pop(); for (const p of partes) { const e = /event: (.+)/.exec(p)?.[1]; if (e) aoReceber(e, /data: (.+)/.exec(p)?.[1]); } });
      res.on("error", () => {}); pronta({ status: 200, fechar: () => req.destroy() });
    });
    req.on("error", () => pronta({ status: 0, fechar() {} }));
  });
}
export async function telasAbertas(x, { telas, porSegundo, segundos }) {
  const { base, pedir, c, tamanho, memoria } = x, marca = `carga-${Date.now()}`, chegou = new Map(), lidas = [], antes = await memoria(); let mandada = 0, chamadas = 0;
  const abertas = [], n = Math.min(telas, tamanho.pessoas);
  for (let i = 1; i <= n; i += 50) abertas.push(...await Promise.all(Array.from({ length: Math.min(50, n - i + 1) }, (_, k) => {
    let vai = null; const eu = i + k;
    return abrirTela(base, eu, (e, dados) => {
      if (e === "vagas" && dados.includes(marca)) chegou.set(eu, performance.now() - mandada);
      // Como o site: junta por 0,3 s e lê a base de novo.
      if (e === "mudou" || e === "tudo") { chamadas++; vai ??= setTimeout(() => { vai = null; lidas.push(pedir("autonomo", eu, "GET", "/v1/autonomo/base", undefined, performance.now(), false)); }, 300); }
    });
  })));
  const ligadas = abertas.filter((t) => t.status === 200).length, comTelas = await memoria();
  const uso = usar(x, { porSegundo, segundos });
  await esperar(segundos * 300); mandada = performance.now(); await c.query("SELECT pg_notify($1, $2)", [CANAL, JSON.stringify({ missao: marca, vaga: [1, 2] })]);
  await esperar(segundos * 200); await c.query("SELECT pg_notify($1, $2)", [CANAL, JSON.stringify({ empresa: "carga", novas: true })]);
  const rs = [...await uso]; await esperar(500); const releram = await Promise.all(lidas); abertas.forEach((t) => t.fechar());
  const m = medir([...rs, ...releram]);
  return { ...m, telas: ligadas, chamadas, vagaMs: Math.round(Math.max(0, ...chegou.values())), kbPorTela: Math.round((comTelas - antes) / Math.max(1, ligadas)), memoriaMB: Math.round(await memoria() / 1024),
    falhas: [...(ligadas === n ? [] : [`${n - ligadas} telas não ligaram`]), ...(chegou.size === ligadas ? [] : [`a vaga chegou a ${chegou.size} de ${ligadas} telas`])] };
}
