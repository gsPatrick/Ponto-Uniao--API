/** Todo mundo no mesmo instante, atrás da mesma coisa. */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { cifrarTexto } from "../../../src/utils/cripto.js";
import { medir } from "../cliente.js";
import { semearVirada } from "../semear.js";

const dia = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
export async function mesmaMissao({ pedir, c }, { pessoas, vagas }) {
  const id = randomUUID(), { rows: [u] } = await c.query("SELECT id, empresa_id FROM unidades ORDER BY id DESC LIMIT 1");
  await c.query(`INSERT INTO missoes (id, empresa_id, unidade_id, funcao, dia, inicio_min, duracao_min, inicio_em, fim_em, fuso, vagas, valor_hora_centavos, endereco, codigo_cifrado, lote, taxa_pct, paga_antes)
    VALUES ($1, $2, $3, 'caixa', $4::date, 1200, 120, ($4::date + time '20:00') AT TIME ZONE 'America/Sao_Paulo', ($4::date + time '22:00') AT TIME ZONE 'America/Sao_Paulo', 'America/Sao_Paulo', $5, 2000, 'Rua Exemplo, 100', $6, $1, 10, true)`, [id, u.empresa_id, u.id, dia(1), vagas, cifrarTexto("123456")]);
  const rs = await Promise.all(Array.from({ length: pessoas }, (_, i) => pedir("autonomo", i + 1, "POST", `/v1/missoes/${id}/reserva`)));
  const deram = rs.filter((r) => r.status === 201).length, { rows: [{ dentro }] } = await c.query("SELECT count(*)::int AS dentro FROM participacoes WHERE missao_id = $1 AND situacao NOT IN ('saiu', 'perdeu')", [id]);
  const falhas = [];
  if (dentro !== vagas || deram !== vagas) falhas.push(`${vagas} lugares, ${deram} respostas de sucesso e ${dentro} pessoas guardadas`);
  const outras = rs.filter((r) => ![201, 409].includes(r.status)); if (outras.length) falhas.push(`${outras.length} respostas fora do esperado: ${[...new Set(outras.map((r) => r.status))]}`);
  return { ...medir(rs), falhas };
}
/** Turma quase cheia: todos querem os últimos lugares, e quem já estava dentro continua. */
export async function mesmaTurma({ pedir, c, tamanho }, { pessoas, lugares, sobram }) {
  const id = randomUUID(), dentroAntes = lugares - sobram;
  await c.query(`INSERT INTO turmas (id, nome, lugar, dia, inicio_min, duracao_min, inicio_em, fim_em, lugares)
    VALUES ($1, 'Turma disputada', 'Rua Exemplo, 100', $2::date, 1200, 120, ($2::date + time '20:00') AT TIME ZONE 'America/Sao_Paulo', ($2::date + time '22:00') AT TIME ZONE 'America/Sao_Paulo', $3)`, [id, dia(60), lugares]);
  if (tamanho.pessoas < pessoas) throw new Error(`o cenário pede ${pessoas} pessoas, e há ${tamanho.pessoas}`);
  const contar = async () => (await c.query("SELECT count(*)::int AS n FROM turma_inscricoes WHERE turma_id = $1 AND situacao = 'inscrita'", [id])).rows[0].n;
  const entrar = (i) => pedir("autonomo", i, "POST", `/v1/cursos/turmas/${id}/inscricao`), falhas = [];
  for (let i = 1; i <= dentroAntes; i++) await entrar(i);
  if (await contar() !== dentroAntes) falhas.push("a turma não começou como devia");
  const rs = await Promise.all(Array.from({ length: pessoas - dentroAntes }, (_, i) => entrar(dentroAntes + i + 1)));
  const deram = rs.filter((r) => r.status < 300).length, dentro = await contar();
  if (dentro !== lugares || deram !== sobram) falhas.push(`sobravam ${sobram} de ${lugares} lugares, ${deram} respostas de sucesso e ${dentro} pessoas dentro`);
  const outras = rs.filter((r) => ![200, 201, 409].includes(r.status)); if (outras.length) falhas.push(`${outras.length} respostas fora do esperado: ${[...new Set(outras.map((r) => r.status))]}`);
  return { ...medir(rs), falhas };
}
export async function mesmoSaldo({ pedir, c, tamanho }, { pedidos, cabem }) {
  const loja = tamanho.lojas, CUSTO = 2 * 4 * 2000 * 1.1; // 2 lugares, 4 horas, R$ 20, mais a taxa de 10%
  const { rows: [u] } = await c.query("INSERT INTO unidades (empresa_id, nome, endereco) SELECT empresa_id, 'Disputa ' || $2::text, 'Rua Exemplo, 100' FROM gestores WHERE email = $1 RETURNING id", [`loja${loja}@exemplo.com`, randomUUID().slice(0, 8)]);
  const saldo = cabem * CUSTO + CUSTO - 1;
  await c.query("INSERT INTO movimentos (unidade_id, tipo, centavos, texto, chave, em) VALUES ($1::uuid, 'recarga', $2, 'Pix', 'disputa-' || $1, now())", [u.id, saldo]);
  const rs = await Promise.all(Array.from({ length: pedidos }, (_, i) => pedir("gestor", loja, "POST", "/v1/empresa/missoes", { roleId: "caixa", unit: u.id, days: [dia(2 + (i % 3))], start: 6 + (i % 12), hours: 4, seats: 2 })));
  const deram = rs.filter((r) => r.status === 201).length;
  const { rows: [f] } = await c.query("SELECT (SELECT count(*) FROM missoes WHERE unidade_id = $1)::int AS missoes, (SELECT sum(centavos) FROM movimentos WHERE unidade_id = $1)::int AS sobra", [u.id]);
  const limitados = rs.filter((r) => r.status === 429).length, falhas = [];
  if (f.sobra !== saldo - f.missoes * CUSTO || f.sobra < 0) falhas.push(`${f.missoes} missões e sobra de ${f.sobra} centavos: o livro não fecha`);
  if (f.missoes !== deram) falhas.push(`${deram} respostas de sucesso e ${f.missoes} missões guardadas`);
  if (deram !== cabem && !(limitados && deram < cabem)) falhas.push(`cabiam ${cabem} e passaram ${deram}`);
  const outras = rs.filter((r) => ![201, 422, 429].includes(r.status)); if (outras.length) falhas.push(`${outras.length} respostas fora do esperado: ${[...new Set(outras.map((r) => `${r.status} ${r.corpo?.error ?? ""}`))]}`);
  return { ...medir(rs), falhas };
}
/** Várias cópias da API acordam às 6h e fecham a mesma semana ao mesmo tempo. Depois, mais uma volta: nada novo pode sair. */
export async function repasseDaSemana({ c, env }, { pessoas, copias }) {
  const esperado = await semearVirada(c, pessoas), inicio = performance.now();
  const virar = () => new Promise((pronto) => { const p = spawn(process.execPath, [fileURLToPath(new URL("../virada.js", import.meta.url))], { env, stdio: ["ignore", "ignore", "inherit"] }); p.on("close", pronto); });
  const saidas = await Promise.all(Array.from({ length: copias }, virar)), segundos = (performance.now() - inicio) / 1000;
  const ler = async () => (await c.query("SELECT count(*)::int AS pix, count(DISTINCT r.conta_id)::int AS pessoas, coalesce(sum(r.centavos), 0)::bigint::text AS total FROM repasses r WHERE r.dia = (now() AT TIME ZONE 'America/Sao_Paulo')::date AND r.criado_em > now() - interval '1 hour' AND EXISTS (SELECT 1 FROM ganhos g WHERE g.repasse_id = r.id AND g.centavos IN (1111, 2222, 3333))")).rows[0];
  const um = await ler(); saidas.push(await virar()); const dois = await ler(), falhas = [];
  if (saidas.some(Boolean)) falhas.push("uma das cópias caiu");
  if (um.pix !== pessoas || um.pessoas !== pessoas) falhas.push(`${pessoas} pessoas e ${um.pix} Pix`);
  if (JSON.stringify(um) !== JSON.stringify(dois)) falhas.push("rodar de novo criou outro Pix");
  const { rows: [{ pago }] } = await c.query("SELECT coalesce(sum(centavos), 0)::int AS pago FROM ganhos WHERE centavos IN (1111, 2222, 3333) AND repasse_id IS NOT NULL");
  if (pago !== esperado) falhas.push(`deviam sair ${esperado} centavos e saíram ${pago}`);
  return { segundos, pedidos: pessoas, erros: 0, falhas };
}
