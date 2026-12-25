/** O que a equipe precisa ver antes de marcar uma suspeita, e a fila dos alertas com a espera de cada um. */
import { QueryTypes } from "sequelize";
import { Alerta, sequelize } from "../../models/index.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { verAlerta } from "../alertas/alertas-decidir.service.js";
import { contaEmVerificacao } from "../alertas/alertas.service.js";
import { reservasDaPessoa } from "../equipe-missoes/reservas.service.js";
import { regrasAgora } from "../regras/regras.service.js";

/** `trava`: a regra de agora. `jaTravada`: outro alerta já segura a conta. As reservas não caem sozinhas: a equipe escolhe. */
export async function efeitoDaSuspeita(contaId) {
  const reservas = await reservasDaPessoa(contaId), { versao, valores } = await regrasAgora();
  const [jaTravada, abertos, confirmados] = await Promise.all([contaEmVerificacao(contaId), Alerta.count({ where: { contaId, situacao: "aberto" } }), Alerta.count({ where: { contaId, situacao: "confirmado" } })]);
  return { trava: valores.FRAUDE_BLOQUEIA_CONTA, jaTravada, regraVersao: versao, alertas: { abertos, confirmados }, reservas };
}
/** `esperaHoras`: desde que a equipe marcou, enquanto está aberto. `solta`: limpar este devolve as reservas, ou as publicações da empresa, porque nenhum outro segura a conta. */
export async function listarAlertas({ situacao, conta, busca = "", limite, cursor }) {
  const valores = { situacao, conta, limite, cursor }, onde = ["true", situacao && "a.situacao = :situacao", conta && "(a.conta_id = :conta OR a.empresa_id = :conta)"].filter(Boolean);
  palavras(busca).forEach((p, i) => { valores[`p${i}`] = contem(p); onde.push(`${semAcentoSql("coalesce(e.nome, n.nome)")} LIKE :p${i}`); });
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT }), DE = `FROM alertas a LEFT JOIN autonomos n ON n.conta_id = a.conta_id LEFT JOIN empresas e ON e.id = a.empresa_id WHERE ${onde.join(" AND ")}`;
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT a.id, coalesce(e.nome, n.nome) AS nome, q.email AS abriu, d.email AS decidiu, (SELECT count(*)::int FROM alertas o WHERE (CASE WHEN a.empresa_id IS NULL THEN o.conta_id = a.conta_id AND o.empresa_id IS NULL ELSE o.empresa_id = a.empresa_id END) AND o.id <> a.id AND o.trava AND o.situacao <> 'limpo') AS outros
      ${DE.replace("WHERE", "LEFT JOIN contas q ON q.id = a.aberto_por LEFT JOIN contas d ON d.id = a.decidido_por WHERE")} ORDER BY a.aberto_em ${situacao === "aberto" ? "ASC" : "DESC"}, a.id LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT count(*)::int AS total ${DE}`),
  ]);
  const por = new Map((await Alerta.findAll({ where: { id: linhas.map((l) => l.id) } })).map((a) => [a.id, a]));
  return emPartes(await Promise.all(linhas.map(async (l) => {
    const a = por.get(l.id);
    return { ...(await verAlerta(a, l.nome ?? "")), abertoPorEmail: l.abriu ?? "", decididoPorEmail: l.decidiu ?? "", outros: l.outros, solta: a.trava && a.situacao !== "limpo" && !l.outros, ...(a.situacao === "aberto" && { esperaHoras: Math.floor((agora() - a.abertoEm) / 36e5) }) };
  })), total, { limite, cursor });
}
