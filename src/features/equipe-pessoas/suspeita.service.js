/** O que a equipe precisa ver antes de marcar uma suspeita, e a fila dos alertas com a espera de cada um. */
import { QueryTypes } from "sequelize";
import { Alerta, Arquivo, sequelize } from "../../models/index.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { verAlerta } from "../alertas/alertas-decidir.service.js";
import { ver } from "../arquivos/arquivos.service.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { contaEmVerificacao } from "../alertas/alertas.service.js";
import { reservasDaPessoa } from "../equipe-missoes/reservas.service.js";
import { regrasAgora } from "../regras/regras.service.js";

/** `trava`: a regra de agora. `jaTravada`: outro alerta já segura a conta. As reservas não caem sozinhas: a equipe escolhe. */
export async function efeitoDaSuspeita(contaId) {
  const reservas = await reservasDaPessoa(contaId), { versao, valores } = await regrasAgora();
  const [jaTravada, abertos, confirmados] = await Promise.all([contaEmVerificacao(contaId), Alerta.count({ where: { contaId, situacao: "aberto" } }), Alerta.count({ where: { contaId, situacao: "confirmado" } })]);
  return { trava: valores.FRAUDE_BLOQUEIA_CONTA, jaTravada, regraVersao: versao, alertas: { abertos, confirmados }, reservas };
}
/** O que a equipe abriu: o arquivo sob suspeita, o que valia antes e, na carteira, as funções pedidas. Map alerta → { arquivo, anterior: { em, arquivo }, funcoes }. */
async function arquivosDoAlerta(ids) {
  const linhas = ids.length ? await sequelize.query(`SELECT a.id, coalesce(d.arquivo_id, c.arquivo_id) AS novo, coalesce(c.funcoes, '[]'::jsonb) AS funcoes, coalesce(d.anteriores[1], o.arquivo_id) AS velho, o.decidida_em AS velho_em
    FROM alertas a LEFT JOIN documentos d ON a.origem = 'documento' AND d.id = a.alvo LEFT JOIN carteiras c ON a.origem = 'carteira' AND c.id = a.alvo
    LEFT JOIN LATERAL (SELECT x.arquivo_id, x.decidida_em FROM carteiras x WHERE x.conta_id = c.conta_id AND x.situacao = 'aceita' AND x.enviada_em < c.enviada_em ORDER BY x.enviada_em DESC LIMIT 1) o ON true WHERE a.id IN (:ids)`, { replacements: { ids }, type: QueryTypes.SELECT }) : [];
  const arquivos = new Map((await Arquivo.findAll({ where: { id: linhas.flatMap((l) => [l.novo, l.velho]).filter(Boolean), situacao: "pronto" } })).map((x) => [x.id, ver(x)]));
  return new Map(linhas.map((l) => { const velho = arquivos.get(l.velho); return [l.id, { arquivo: arquivos.get(l.novo) ?? null, anterior: velho ? { em: l.velho_em ?? velho.em, arquivo: velho } : null, funcoes: l.funcoes }]; }));
}
/** `esperaHoras`: desde que a equipe marcou, enquanto está aberto. `solta`: limpar este devolve as reservas, ou as publicações da empresa, porque nenhum outro segura a conta. */
export async function listarAlertas({ situacao, conta, busca = "", limite, cursor }) {
  const valores = { situacao, conta, limite, cursor }, onde = ["true", situacao && (situacao === "decididos" ? "a.situacao <> 'aberto'" : "a.situacao = :situacao"), conta && "(a.conta_id = :conta OR a.empresa_id = :conta)"].filter(Boolean);
  palavras(busca).forEach((p, i) => { valores[`p${i}`] = contem(p); onde.push(`${semAcentoSql("coalesce(e.nome, n.nome)")} LIKE :p${i}`); });
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT }), DE = `FROM alertas a LEFT JOIN autonomos n ON n.conta_id = a.conta_id LEFT JOIN empresas e ON e.id = a.empresa_id WHERE ${onde.join(" AND ")}`;
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT a.id, a.conta_id, coalesce(e.nome, n.nome) AS nome, q.email AS abriu, d.email AS decidiu, (SELECT count(*)::int FROM alertas o WHERE (CASE WHEN a.empresa_id IS NULL THEN o.conta_id = a.conta_id AND o.empresa_id IS NULL ELSE o.empresa_id = a.empresa_id END) AND o.id <> a.id AND o.trava AND o.situacao <> 'limpo') AS outros
      ${DE.replace("WHERE", "LEFT JOIN contas q ON q.id = a.aberto_por LEFT JOIN contas d ON d.id = a.decidido_por WHERE")} ORDER BY ${situacao === "decididos" ? "a.decidido_em DESC NULLS LAST" : `a.aberto_em ${situacao === "aberto" ? "ASC" : "DESC"}`}, a.id LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT count(*)::int AS total ${DE}`),
  ]);
  const fotos = await fotosParaEquipe(linhas.map((l) => l.conta_id)), arquivos = await arquivosDoAlerta(linhas.map((l) => l.id));
  const por = new Map((await Alerta.findAll({ where: { id: linhas.map((l) => l.id) } })).map((a) => [a.id, a]));
  return emPartes(await Promise.all(linhas.map(async (l) => {
    const a = por.get(l.id);
    return { ...(await verAlerta(a, l.nome ?? "")), foto: a.empresaId ? "" : fotos.get(l.conta_id) ?? "", ...(arquivos.get(l.id) ?? { arquivo: null, anterior: null, funcoes: [] }), abertoPorEmail: l.abriu ?? "", decididoPorEmail: l.decidiu ?? "", outros: l.outros, solta: a.trava && a.situacao !== "limpo" && !l.outros, ...(a.situacao === "aberto" && { esperaHoras: Math.floor((agora() - a.abertoEm) / 36e5) }) };
  })), total, { limite, cursor });
}
