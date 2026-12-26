/** Quanto espera a equipe em cada fila, e desde quando. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { desdeRecente } from "../pagamentos/chave-alerta.service.js";
import { FILAS, TROCAS_DE_PRAZO } from "./filas.constants.js";
import { TAREFA_NOME } from "./tarefas-nomes.js";

export async function filas() {
  const sql = Object.entries(FILAS).map(([nome, f]) => `SELECT '${nome}' AS nome, count(*)::int AS quantos, min(${f.desde}) AS desde, ${f.valor ? `coalesce(sum(${f.valor}), 0)` : "NULL"}::bigint AS centavos, ${f.ate ? `min(${f.prazo})` : "NULL"}::timestamptz AS ate ${f.de}`).join(" UNION ALL ");
  const linhas = await sequelize.query(`WITH ${TROCAS_DE_PRAZO} ${sql}`, { replacements: { hoje: diaEm(agora()), agora: agora(), recente: await desdeRecente() }, type: QueryTypes.SELECT });
  return Object.fromEntries(linhas.map((l) => [l.nome, { quantos: l.quantos, desde: l.desde, ...(FILAS[l.nome].valor && { total: reais(l.centavos) }), ...(FILAS[l.nome].ate && { ate: l.ate, atrasado: !!l.ate && l.ate < agora() }) }]));
}
/** Tarefa automática que falhou na última vez. `titulo` é o que a tela mostra; `erro`, para quem cuida do sistema. */
export const tarefasComFalha = async () => (await sequelize.query("SELECT nome, ultima_em AS em, erro FROM tarefas WHERE ok = false ORDER BY nome", { type: QueryTypes.SELECT })).map((t) => ({ ...t, titulo: TAREFA_NOME[t.nome] ?? "serviço do sistema" }));
