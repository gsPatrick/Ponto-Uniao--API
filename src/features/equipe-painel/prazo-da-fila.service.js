/** O prazo interno de cada caso nas listas da equipe. É o mesmo da agenda: sai das mesmas FILAS. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { FILAS, TROCAS_DE_PRAZO } from "./filas.constants.js";

/** Põe `responderAte` e `atrasado` em cada item. Sem prazo, ou fora da fila: null, e `atrasado` fica como estava (a antecipação tem o dela). `filas`: as que aquela lista mostra. `podeEstar`: descarta sem ir ao banco o item que não é da fila. */
export async function comPrazo(filas, lista, podeEstar = () => true) {
  const ids = lista.itens.filter(podeEstar).map((i) => i.id);
  const sql = `WITH ${TROCAS_DE_PRAZO} ${filas.map((nome) => { const f = FILAS[nome]; return `SELECT id, prazo FROM (SELECT ${f.id} AS id, ${f.prazo} AS prazo ${f.de} AND ${f.id} IN (:ids)) y WHERE prazo IS NOT NULL`; }).join(" UNION ALL ")}`;
  const linhas = ids.length ? await sequelize.query(sql, { replacements: { ids, agora: agora() }, type: QueryTypes.SELECT }) : [];
  const prazos = new Map(linhas.map((l) => [l.id, l.prazo]));
  return { ...lista, itens: lista.itens.map((i) => { const ate = prazos.get(i.id) ?? null; return { ...i, responderAte: ate, atrasado: ate ? ate < agora() : i.atrasado ?? false }; }) };
}
