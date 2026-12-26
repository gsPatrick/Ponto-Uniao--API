/** Turmas que já terminaram e ainda têm gente sem marca: é o lembrete do Início. A mais antiga primeiro. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { verTurma } from "../turmas/turmas-equipe.service.js";

const DE = "FROM turmas t WHERE t.cancelada_em IS NULL AND t.fim_em <= :agora AND EXISTS (SELECT 1 FROM turma_inscricoes i WHERE i.turma_id = t.id AND i.situacao = 'inscrita')";
export async function turmasPorMarcar({ busca = "", limite, cursor }) {
  const valores = { agora: agora(), limite, cursor };
  const de = `${DE} ${palavras(busca).map((p, i) => { valores[`p${i}`] = contem(p); return `AND ${semAcentoSql("t.nome || ' ' || t.lugar")} LIKE :p${i}`; }).join(" ")}`;
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT });
  const [ids, [{ total }]] = await Promise.all([consultar(`SELECT t.id ${de} ORDER BY t.fim_em, t.id LIMIT :limite OFFSET :cursor`), consultar(`SELECT count(*)::int AS total ${de}`)]);
  const itens = [];
  for (const { id } of ids) { const { people, ...t } = await verTurma(id); itens.push({ ...t, porMarcar: people.filter((p) => p.stage === "inscrita").length }); }
  return emPartes(itens, total, { limite, cursor });
}
