/**
 * Um motor só para todo relatório das três áreas. A tela, o PDF e a planilha usam a mesma consulta e os mesmos filtros: os números são sempre iguais.
 *
 * Cada relatório: { nome, precisa?, filtros, situacoes?, semDia?, semPeriodo?, dentro?, base(quem, f), somas, linha(l, ctx), colunas }
 *   base     uma linha por registro, já com o período (:de e :ate) e com quem pode ver. Colunas que o motor conhece: id, dia, ordem, unidade_id, funcao, situacao, busca
 *   dentro   filtros que a própria base aplica, porque depois de somar a coluna não existe mais
 *   semDia   a linha não é de um dia: o PDF não separa por mês
 *   somas    [nome, sql, "brl" | "n" | "h" | "nota"]; a primeira é o número grande
 */
import { ehFuncao } from "../../config/funcoes.js";
import { pode } from "../../middlewares/perfil.js";
import { Auditoria } from "../../models/index.js";
import { invalido, naoExiste, proibido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { diaMes, mesMais, nomeDoMes } from "../../utils/calendario.js";
import { emFila } from "../../utils/em-fila.js";
import { emPartes } from "../../utils/paginar.js";
import { planilha } from "../../utils/planilha.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, somarDias } from "../../utils/tempo.js";
import { assinatura, nomeDaTaxa } from "../conteudo/emissor.service.js";
import { consulta } from "../ganhos/ganhos-lista.service.js";
import empresa from "./da-empresa.js";
import equipe from "./da-equipe.js";
import autonomo, { nomeDe } from "./do-autonomo.js";
import { brl, contar, data, horas, nomeDaFuncao, nota } from "./pecas.js";

export const RELATORIOS = { autonomo, empresa, equipe };
export const PERIODOS = ["semana", "mes", "passado", "tres", "ano", "tudo", "datas"];
export const LINHAS_MAX = 5000;
const fimDoMes = (mes) => somarDias(`${mesMais(mes, 1)}-01`, -1);

/** O mês vai até o último dia: a missão marcada para depois de hoje também aparece. */
export function periodoDe({ periodo, de, ate }, hoje = diaEm(agora())) {
  const mes = hoje.slice(0, 7), um = (m, n = m) => ({ de: `${m}-01`, ate: fimDoMes(n) });
  if (periodo === "datas") {
    if (!de || !ate) throw invalido("dado-invalido", "Escolha as duas datas.", { campo: de ? "ate" : "de" });
    if (de > ate) throw invalido("dado-invalido", "A primeira data precisa vir antes da segunda.", { campo: "ate" });
    return { de, ate };
  }
  return { semana: { de: somarDias(hoje, -6), ate: hoje }, mes: um(mes), passado: um(mesMais(mes, -1)), tres: um(mesMais(mes, -2), mes), ano: { de: `${hoje.slice(0, 4)}-01-01`, ate: `${hoje.slice(0, 4)}-12-31` }, tudo: { de: "2000-01-01", ate: "2999-12-31" } }[periodo];
}
const FORMATO = { brl, n: (v) => Number(v ?? 0).toLocaleString("pt-BR"), h: (v) => horas(Number(v ?? 0)), nota: (v) => (Number(v) > 0 ? nota(v) : "Nenhuma") }; // sem avaliação não é nota zero

/** quem: { area, contaId } | { area, gestor } | { area }. Confere o que a pessoa pode ver antes de montar qualquer consulta. */
async function preparar(quem, id, q) {
  const r = Object.hasOwn(RELATORIOS[quem.area], id) ? RELATORIOS[quem.area][id] : null, g = quem.gestor;
  if (!r) throw naoExiste("Este relatório não existe.");
  if (r.precisa && !pode(g, r.precisa)) throw proibido();
  const situacoes = typeof r.situacoes === "function" ? await r.situacoes() : r.situacoes ?? [], tem = (f) => r.filtros.includes(f);
  // Filtro que o relatório não tem é recusado: ignorar faria a pessoa ler um número achando que era outro.
  for (const f of ["unidade", "funcao", "situacao", "busca"]) if (q[f] && !tem(f)) throw invalido("dado-invalido", "Este relatório não tem este filtro.", { campo: f });
  if (q.funcao && !ehFuncao(q.funcao)) throw invalido("dado-invalido", "Escolha uma função da lista.", { campo: "funcao" });
  if (q.situacao && !situacoes.some(([s]) => s === q.situacao)) throw invalido("dado-invalido", "Escolha uma opção da lista.", { campo: "situacao" });
  if (g?.unidadeId && q.unidade && q.unidade !== g.unidadeId) throw naoExiste("Não encontramos esta unidade.");
  const unidade = q.unidade || g?.unidadeId || undefined, termos = tem("busca") ? palavras(q.busca) : [], tempo = r.semPeriodo ? {} : periodoDe(q);
  const valores = { ...tempo, contaId: quem.contaId, empresaId: g?.empresaId, unidade, funcao: q.funcao || undefined, situacao: q.situacao || undefined, agora: agora(), hoje: diaEm(agora()), ...Object.fromEntries(termos.map((p, i) => [`b${i}`, contem(p)])) };
  const dentro = (f) => r.dentro?.includes(f), base = r.base({ empresa: g?.empresa }, { unidade: unidade ? "AND m.unidade_id = :unidade" : "", funcao: q.funcao ? "AND m.funcao = :funcao" : "" });
  const onde = [unidade && !dentro("unidade") && "unidade_id = :unidade", q.funcao && !dentro("funcao") && "funcao = :funcao", q.situacao && "situacao = :situacao", ...termos.map((_, i) => `${semAcentoSql("busca")} LIKE :b${i}`)].filter(Boolean);
  const ctx = { situacoes, taxa: quem.area === "empresa" ? await nomeDaTaxa() : "" };
  return { r, ctx, valores, de: `FROM (${base}) t ${onde.length ? `WHERE ${onde.join(" AND ")}` : ""}`, tempo, unidade, termos };
}
const nomeEm = (n, ctx) => (typeof n === "function" ? n(ctx) : n);
async function ler({ r, ctx, valores, de }, { limite, cursor }) {
  const [linhas, [soma]] = await emFila([
    () => consulta(`SELECT * ${de} ORDER BY ordem DESC, id LIMIT :limite OFFSET :cursor`, { ...valores, limite, cursor }),
    () => consulta(`SELECT count(*)::int AS total, ${r.somas.map(([, sql], i) => `coalesce(${sql}, 0) AS s${i}`).join(", ")} ${de}`, valores),
  ]);
  return { linhas, total: soma.total, somas: r.somas.map(([n, , f], i) => ({ nome: nomeEm(n, ctx), valor: FORMATO[f](soma[`s${i}`]) })) };
}
const naTela = (r, ctx, l) => { const { texto, apoio = "", valor = "", selo } = r.linha(l, ctx); return { id: String(l.id), data: r.semDia ? "" : l.dia, texto, apoio: apoio || "", valor, selo: selo ? { texto: selo[0], tom: selo[1] } : null }; };

export async function ver(quem, id, q) {
  const p = await preparar(quem, id, q), { linhas, total, somas } = await ler(p, q);
  return { id, nome: p.r.nome, periodo: p.tempo, somas, situacoes: p.ctx.situacoes.map(([i, nome]) => ({ id: i, nome })), ...emPartes(linhas.map((l) => naTela(p.r, p.ctx, l)), total, q) };
}
const TUDO = { limite: LINHAS_MAX, cursor: 0 };
/** Arquivo baixado pela equipe sai do nosso controle: fica no Registro. */
async function registrar(quem, id, formato, q, linhas, total) {
  if (quem.area !== "equipe") return;
  const { periodo, de, ate, funcao, situacao, busca } = q, filtros = Object.fromEntries(Object.entries({ periodo, de, ate, funcao, situacao, busca }).filter(([, v]) => v));
  await Auditoria.create({ contaId: quem.contaId, acao: "relatorio.baixar", alvo: id, detalhe: { ...filtros, formato, linhas, total }, ip: quem.ip, em: agora() });
}
export async function csv(quem, id, q) {
  const p = await preparar(quem, id, q), { linhas, total } = await ler(p, TUDO);
  await registrar(quem, id, "planilha", q, linhas.length, total);
  return planilha(p.r.colunas.map(([n]) => nomeEm(n, p.ctx)), linhas.map((l) => p.r.colunas.map(([, valor]) => valor(l, p.ctx))));
}
const QUEM = { autonomo: "extrato", empresa: "gastos", equipe: "extrato" };
const escrito = ({ de, ate }) => (!de ? "Hoje" : de === "2000-01-01" ? "Desde o começo" : de === ate ? data(de) : `${data(de)} a ${data(ate)}`);
/** O que o modelo `relatorio` desenha. Separado por mês, quando a linha tem dia. */
export async function papel(quem, id, q) {
  const p = await preparar(quem, id, q), { r, ctx } = p, { linhas, total, somas } = await ler(p, TUDO);
  await registrar(quem, id, "pdf", q, linhas.length, total);
  const meses = new Map();
  for (const l of linhas) { const { selo, data: dia, ...t } = naTela(r, ctx, l), k = dia ? dia.slice(0, 7) : ""; if (!meses.has(k)) meses.set(k, []); meses.get(k).push({ ...t, data: dia ? diaMes(dia) : "", apoio: [t.apoio, selo?.texto].filter(Boolean).join(", ") }); }
  const unidade = p.unidade && quem.gestor && (await consulta("SELECT nome FROM unidades WHERE id = :id AND empresa_id = :empresaId", { id: p.unidade, empresaId: quem.gestor.empresaId }))[0]?.nome;
  const g = quem.gestor?.empresa;
  return {
    titulo: r.nome, emitido: diaEm(agora()), quem: g ? ["Empresa", g.razao || g.nome] : quem.area === "autonomo" ? ["Nome", quem.nome] : null,
    filtros: [["Período", escrito(p.tempo)], ["Unidade", unidade], ["Função", q.funcao && nomeDaFuncao(q.funcao)], ["Situação", q.situacao && nomeDe(ctx.situacoes, q.situacao)], ["Busca", p.termos.length ? q.busca : ""]],
    somas, blocos: [...meses].map(([k, itens]) => ({ titulo: k ? nomeDoMes(k) : r.nome, linhas: itens })), cortado: linhas.length < total ? `Este arquivo mostra as primeiras ${contar(linhas.length, "linha", "linhas")} de ${total.toLocaleString("pt-BR")}. Os totais são de todas. Para ver o resto, escolha um período menor.` : "",
    papel: { ...await assinatura(QUEM[quem.area]), titulo: r.nome, observacao: "" },
  };
}
