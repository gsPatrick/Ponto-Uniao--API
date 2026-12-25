/** Decide o que está na hora e garante que duas cópias da API não façam a mesma tarefa juntas. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../models/index.js";
import { conectar } from "../providers/banco-direto/index.js";
import { log } from "../utils/log.js";
import { agora } from "../utils/relogio.js";

const DE_NOVO_MS = 5 * 6e4; // deu erro: tenta de novo sem esperar a próxima semana
const consultar = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const naHora = (t, antes) => !antes?.ultima_em || antes.ultima_em < t.quando(agora()) || (antes.ok === false && agora() - antes.ultima_em >= DE_NOVO_MS);

/** A trava vive na conexão: se esta cópia cair, o Postgres solta sozinho. */
export function criarAgendador(tarefas) {
  const [ocupados, livres] = [new Set(), new Map()];
  let conexao = null, abrindo = null, parado = false;

  async function trava() {
    if (conexao) return conexao;
    abrindo ??= conectar().then((c) => { conexao = c; c.once("end", () => { if (conexao === c) conexao = null; }); return c; }).finally(() => { abrindo = null; });
    return abrindo;
  }
  /** Os grupos andam juntos e a conexão da trava é uma só: cada pergunta espera a anterior. O `pg` 9 não aceita duas ao mesmo tempo. */
  let vez = Promise.resolve();
  const perguntar = (c, ...sql) => { const minha = vez.then(() => c.query(...sql)); vez = minha.catch(() => {}); return minha; };
  const travar = async (c, nome) => (await perguntar(c, "SELECT pg_try_advisory_lock(hashtext('ponto-tarefa'), hashtext($1)) AS minha", [nome])).rows[0].minha;
  const soltar = (c, nome) => perguntar(c, "SELECT pg_advisory_unlock(hashtext('ponto-tarefa'), hashtext($1))", [nome]).catch(() => {});

  async function fazer(t) {
    let erro = "";
    // As de dinheiro contam as falhas em vez de lançar: também valem uma nova tentativa.
    try { const r = await t.fazer(); if (r?.falhas) erro = `${r.falhas} falharam.`; } catch (e) { erro = `${e.name}: ${e.message}`.slice(0, 300); log.error({ tarefa: t.nome, motivo: e.message }, "tarefa automática falhou"); }
    return erro;
  }
  const anotar = (nome, em, erro) => sequelize.query(`INSERT INTO tarefas (nome, ultima_em, ok, erro) VALUES (:nome, :em, :ok, :erro)
    ON CONFLICT (nome) DO UPDATE SET ultima_em = EXCLUDED.ultima_em, ok = EXCLUDED.ok, erro = EXCLUDED.erro`, { replacements: { nome, em, ok: !erro, erro } });

  /** Devolve true se fez. */
  async function cuidar(t) {
    if (t.livre) {
      if (!naHora(t, livres.get(t.nome))) return false;
      livres.set(t.nome, { ultima_em: agora(), ok: !(await fazer(t)) });
      return true;
    }
    const c = await trava();
    if (!(await travar(c, t.nome))) return false;
    try {
      // Só depois da trava: a outra cópia pode ter acabado de fazer.
      const [antes] = await consultar("SELECT ultima_em, ok FROM tarefas WHERE nome = :nome", { nome: t.nome });
      if (!naHora(t, antes)) return false;
      const em = agora();
      await anotar(t.nome, em, await fazer(t));
      return true;
    } finally { await soltar(c, t.nome); }
  }
  async function cuidarDoGrupo(grupo, lista) {
    if (ocupados.has(grupo)) return [];
    ocupados.add(grupo);
    const feitas = [];
    try {
      for (const t of lista) {
        if (parado) break;
        // Banco fora do ar em uma tarefa não tira a vez das outras.
        try { if (await cuidar(t)) feitas.push(t.nome); } catch (e) { log.error({ tarefa: t.nome, motivo: e.message }, "não deu para cuidar da tarefa"); }
      }
    } finally { ocupados.delete(grupo); }
    return feitas;
  }
  let andando = Promise.resolve([]);
  return {
    /** Uma volta: devolve os nomes do que rodou. */
    async rodar() {
      const registro = new Map((await consultar("SELECT nome, ultima_em, ok FROM tarefas")).map((l) => [l.nome, l]));
      const vencidas = tarefas.filter((t) => naHora(t, t.livre ? livres.get(t.nome) : registro.get(t.nome)));
      const volta = Promise.all([...Map.groupBy(vencidas, (t) => t.grupo)].map(([g, lista]) => cuidarDoGrupo(g, lista))).then((x) => x.flat());
      andando = Promise.allSettled([andando, volta]);
      return volta;
    },
    /** Espera o que está no meio e solta a conexão. */
    async parar() { parado = true; await andando; const c = conexao ?? await abrindo?.catch(() => null); conexao = null; await c?.end().catch(() => {}); },
  };
}
