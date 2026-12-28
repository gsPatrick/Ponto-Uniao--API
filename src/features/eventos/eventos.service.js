/** Mudança ao vivo (Server-Sent Events). Um LISTEN por cópia da API serve todas as telas abertas nela. */
import { randomInt } from "node:crypto";
import { escutar } from "../../providers/banco-direto/index.js";
import { AppError, proibido } from "../../utils/app-error.js";
import { log } from "../../utils/log.js";
import { CANAL } from "../avisos/avisar.service.js";
import { ATRASO_MAX_BYTES, BATIMENTO_MS, CONFERIR_MS, NO_TOTAL, NOVAS_POR_SEGUNDO, POR_CONTA, VAGAS_MS, VOLTA_MS } from "./eventos.constants.js";
import { gestoresDe, oQueVai, podeSaber, sessoesQueValem } from "./eventos-alcance.service.js";

const telas = new Set();
const prontas = () => [...telas].filter((t) => t.pronta);
let ouvindo = null, relogios = [], fechado = false, serie = 0;

function sair(tela, motivo) {
  if (!telas.delete(tela)) return;
  if (motivo) tela.res.write(`event: ${motivo}\ndata: {}\n\n`);
  tela.res.end();
}
function escrever(tela, texto) {
  if (tela.res.writableLength > ATRASO_MAX_BYTES) { telas.delete(tela); tela.res.destroy(); } else tela.res.write(texto);
}
const mandar = (tela, evento, dados = {}) => escrever(tela, `id: ${Date.now()}-${++serie}\nevent: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);

const autonomos = () => prontas().filter((t) => t.conta.tipo === "autonomo");
let vagas = new Map(), relogioVagas = null, faltam = [], relogioNovas = null, outraVolta = false;
/**
 * Quem está olhando a lista vê a vaga acabar ou abrir em até um segundo, com o número já no recado: ninguém precisa buscar nada.
 * Vai para todos os autônomos com a tela aberta. O id é sorteado e não diz nada a quem não recebeu a missão, como quem a loja bloqueou: a tela ignora o que não conhece.
 */
function contarVaga(id, vaga) {
  vagas.set(id, vaga);
  relogioVagas ??= setTimeout(() => {
    const dados = { missoes: Object.fromEntries(vagas) }; vagas = new Map(); relogioVagas = null;
    for (const t of autonomos()) mandar(t, "vagas", dados);
  }, VAGAS_MS).unref();
}
/** Missão nova: cada pessoa vê uma lista diferente, então cada tela lê a sua. Aos poucos: todas juntas derrubariam a API. Publicou outra no meio? Mais uma volta, e só uma. */
function chamarParaNovas() {
  if (relogioNovas) { outraVolta = true; return; }
  faltam = autonomos();
  const passo = () => {
    for (let n = Math.ceil(NOVAS_POR_SEGUNDO / 5); n && faltam.length;) { const t = faltam.shift(); if (telas.has(t)) { mandar(t, "mudou", {}); n--; } }
    if (!faltam.length && outraVolta) { outraVolta = false; faltam = autonomos(); }
    if (!faltam.length) { clearInterval(relogioNovas); relogioNovas = null; }
  };
  relogioNovas = setInterval(passo, 200).unref(); passo();
}
function receber(bruto) {
  let m;
  try { m = JSON.parse(bruto); } catch { return; }
  if ("vaga" in m) contarVaga(m.missao, m.vaga);
  if (m.novas) chamarParaNovas();
  const dados = oQueVai(m);
  for (const t of prontas()) if (podeSaber(t, m)) mandar(t, "mudou", dados);
}
/** Sessão encerrada fecha; papel e unidade trocados passam a valer. */
export async function conferirTelas() {
  const abertas = prontas();
  if (!abertas.length) return;
  const [valem, gestores] = await Promise.all([sessoesQueValem([...new Set(abertas.map((t) => t.sessao.id))]), gestoresDe([...new Set(abertas.map((t) => t.conta.id))])]);
  for (const t of abertas) {
    t.gestor = gestores.get(t.conta.id) ?? null;
    if (!valem.has(t.sessao.id) || (t.conta.tipo === "gestor" && !t.gestor)) sair(t, "sair");
  }
}
/** Liga na primeira tela que abrir. Se o banco não deixar, a próxima tenta de novo. */
async function ligar() {
  ouvindo ??= escutar(CANAL, receber, () => { for (const t of prontas()) mandar(t, "tudo"); });
  try { await ouvindo; } catch (e) { ouvindo = null; throw e; }
  if (relogios.length || fechado) return;
  relogios = [
    setInterval(() => { for (const t of prontas()) escrever(t, ": vivo\n\n"); }, BATIMENTO_MS),
    setInterval(() => conferirTelas().catch((e) => log.warn({ motivo: e.message }, "não deu para conferir as telas abertas")), CONFERIR_MS),
  ];
  relogios.forEach((r) => r.unref());
}
/** `voltou`: a tela já esteve ligada e pode ter perdido algo. Não guardamos o que passou: ela busca tudo. */
export async function abrir(conta, sessao, res, { voltou }) {
  if (fechado || telas.size >= NO_TOTAL) throw new AppError(503, "cheio", "Não deu para acompanhar ao vivo agora.", { espera: 30 });
  if ([...telas].filter((t) => t.conta.id === conta.id).length >= POR_CONTA) throw new AppError(429, "muitas-telas", "Muitas telas abertas nesta conta. Feche uma delas.", { espera: 30 });
  const tela = { conta: { id: conta.id, tipo: conta.tipo }, sessao: { id: sessao.id }, gestor: null, res };
  // Entra na conta antes de esperar o banco: várias juntas não passam do limite.
  telas.add(tela);
  res.on("close", () => telas.delete(tela));
  try {
    const [gestores] = await Promise.all([gestoresDe([conta.id]), ligar()]);
    tela.gestor = gestores.get(conta.id) ?? null;
    if (conta.tipo === "gestor" && !tela.gestor) throw proibido("Termine o seu cadastro para entrar.", "cadastro-pendente");
  } catch (e) { telas.delete(tela); throw e; }
  if (!telas.has(tela)) return; // a pessoa fechou enquanto o banco respondia
  // `no-transform` impede a compressão, que seguraria as mensagens.
  res.status(200).set({ "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "private, no-cache, no-transform", "X-Accel-Buffering": "no" });
  res.write(`retry: ${randomInt(...VOLTA_MS)}\n\n`);
  tela.pronta = true;
  mandar(tela, voltou ? "tudo" : "ligado");
}
/** Ao encerrar a API: fecha as telas, os relógios e a conexão. */
export async function pararEventos() {
  fechado = true;
  relogios.forEach(clearInterval); clearTimeout(relogioVagas); clearInterval(relogioNovas); relogioVagas = relogioNovas = null; vagas.clear();
  relogios = [];
  for (const t of prontas()) sair(t);
  const parar = await ouvindo?.catch(() => null);
  ouvindo = null;
  await parar?.();
}
