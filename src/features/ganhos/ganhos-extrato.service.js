/** Aba Extrato: todos os Pix, por mês, com busca, planilha e informe do ano. */
import { funcao } from "../../config/funcoes.js";
import { Repasse } from "../../models/index.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { naoExiste } from "../../utils/app-error.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { planilha, Valor } from "../../utils/planilha.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { nomesFuncoes, semAcento, semAcentoSql } from "../../utils/valor-sql.js";
import { assinatura } from "../conteudo/emissor.service.js";
import { MES_DO_PIX as MES, RECEBIDO, VALEM } from "./ganhos-base.service.js";
import { comItens, consulta } from "./ganhos-lista.service.js";

const TIPO = { repasse: "semanal", antes: "antecipado" };
/** Todas as palavras precisam estar na mesma missão, em qualquer ordem, como o `finds` do front. */
function filtro({ tipo = "tudo", mes, ano, busca = "" }) {
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  const partes = [TIPO[tipo] && "r.tipo = :tipo", mes && `${MES} = :mes`, ano && `left(${MES}, 4) = :ano`];
  if (palavras.length) partes.push(`EXISTS (SELECT 1 FROM ganhos g JOIN missoes m ON m.id = g.missao_id JOIN empresas e ON e.id = m.empresa_id JOIN ${nomesFuncoes()} ON nomes.funcao = m.funcao
    WHERE g.repasse_id = r.id AND ${palavras.map((_, i) => `position(:p${i} IN nomes.nome || ' ' || ${semAcentoSql("e.nome")}) > 0`).join(" AND ")})`);
  return { sql: partes.filter(Boolean).join(" AND ") || "true", valores: { tipo: TIPO[tipo], mes, ano: ano && String(ano), ...Object.fromEntries(palavras.map((p, i) => [`p${i}`, p])) } };
}
const DELE = "r.conta_id = :contaId AND r.situacao IN (:valem)";
const ORDEM = "ORDER BY r.dia DESC, r.criado_em DESC";

export async function extrato(contaId, { limite, cursor, ...q }) {
  const f = filtro(q);
  const valores = { ...f.valores, contaId, valem: VALEM, recebido: RECEBIDO }, saiu = `${f.sql} AND r.situacao IN (:recebido)`, falta = `${f.sql} AND r.situacao NOT IN (:recebido)`;
  const [meses, ids] = await Promise.all([
    consulta(`SELECT ${MES} AS mes, count(*) FILTER (WHERE ${f.sql}) AS n, coalesce(sum(r.centavos) FILTER (WHERE ${saiu}), 0)::bigint AS total,
      count(*) FILTER (WHERE ${falta}) AS "nCaminho", coalesce(sum(r.centavos) FILTER (WHERE ${falta}), 0)::bigint AS caminho,
      coalesce(sum((SELECT count(*) FROM ganhos i WHERE i.repasse_id = r.id)) FILTER (WHERE ${saiu}), 0)::int AS missoes FROM repasses r WHERE ${DELE} GROUP BY 1 ORDER BY 1 DESC`, valores),
    consulta(`SELECT r.id, EXISTS (SELECT 1 FROM contestacoes c JOIN ganhos g ON g.id = c.ganho_id WHERE g.repasse_id = r.id AND c.situacao = 'analise') AS contestado
      FROM repasses r WHERE ${DELE} AND ${f.sql} ${ORDEM}, r.id LIMIT :limite OFFSET :cursor`, { ...valores, limite, cursor }),
  ]);
  const linhas = new Map((await Repasse.findAll({ where: { id: ids.map((i) => i.id) } })).map((r) => [r.id, r]));
  const itens = await comItens(ids.map((i) => linhas.get(i.id)));
  const soma = (campo) => meses.reduce((t, m) => t + m[campo], 0);
  return {
    ...emPartes(itens.map((p, i) => ({ ...p, contestado: ids[i].contestado })), soma("n"), { limite, cursor }),
    soma: reais(soma("total")), aCaminho: { total: reais(soma("caminho")), n: soma("nCaminho") }, missoes: soma("missoes"), meses: meses.map((m) => ({ mes: m.mes, name: nomeDoMes(m.mes), total: reais(m.total), n: m.n, aCaminho: { total: reais(m.caminho), n: m.nCaminho } })),
  };
}
/** Os Pix que valem, com os mesmos filtros da tela. */
export async function idsDoExtrato(contaId, q) {
  const f = filtro(q);
  return (await consulta(`SELECT r.id FROM repasses r WHERE ${DELE} AND ${f.sql}`, { ...f.valores, contaId, valem: VALEM })).map((r) => r.id);
}
export async function umPix(contaId, id) {
  const r = await Repasse.findOne({ where: { id, contaId } });
  if (!r) throw naoExiste("Não encontramos este Pix.");
  return { ...(await comItens([r]))[0], papel: await assinatura("pix", r.conteudoVersao) };
}
export async function extratoCsv(contaId, q) {
  const f = filtro(q);
  const ids = await consulta(`SELECT r.id FROM repasses r WHERE ${DELE} AND ${q.id ? "r.id = :id" : f.sql}`, { ...f.valores, contaId, valem: q.id ? VALEM : RECEBIDO, id: q.id });
  const pixes = await comItens(await Repasse.findAll({ where: { id: ids.map((i) => i.id) }, order: [["dia", "DESC"], ["criadoEm", "DESC"]] }));
  const linha = (p) => (i, n) => [p.date, p.credito ? "Crédito" : p.early ? "Antecipado" : "Repasse", i.date, funcao(i.role).nome, i.place, new Valor(Math.round(i.pay * 100)), new Valor(n ? 0 : Math.round(p.fee * 100))];
  return planilha(["Pagamento", "Tipo", "Data da missão", "Função", "Loja", "Valor", "Taxa do Pix"], pixes.flatMap((p) => p.items.map(linha(p))));
}
/** Só o que o banco confirmou. */
export async function informe(contaId, ano = Number(diaEm(agora()).slice(0, 4))) {
  const meses = await consulta(`SELECT ${MES} AS mes, count(*) AS n, sum(r.centavos)::bigint AS total FROM repasses r WHERE r.conta_id = :contaId AND r.situacao = 'pago' AND left(${MES}, 4) = :ano GROUP BY 1 ORDER BY 1 DESC`, { contaId, ano: String(ano) });
  return { ano, papel: await assinatura("informe", null, { ano }), meses: meses.map((m) => ({ mes: m.mes, name: nomeDoMes(m.mes), valor: reais(m.total), n: m.n })), total: reais(meses.reduce((t, m) => t + m.total, 0)) };
}
