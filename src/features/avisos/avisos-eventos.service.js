/** Os avisos guardados: quais são desta pessoa, no formato `events[]` do front. */
import { QueryTypes } from "sequelize";
import { FIXOS_NO_SINO } from "../../config/conteudo/avisos.js";
import { AvisoLido, sequelize } from "../../models/index.js";
import { FUSO, momentoEm } from "../../utils/tempo.js";
import { daqui } from "../../utils/relogio.js";
import { AREA, DA_MISSAO, SINO_DIAS, SO_CELULAR, TIPOS } from "./avisos.constants.js";
import { poderesDe } from "./avisos-regras.service.js";

const NA_BASE = 50;
/** Mesmo formato do front ("e" + hora + número): o começo do id diz o que ele é. */
const ID = "'e' || (extract(epoch FROM e.em) * 1000)::bigint || '-' || e.id";
const DELE = `(e.conta_id = :conta OR (e.empresa_id = :empresa AND (:unidade::uuid IS NULL OR e.unidade_id = :unidade::uuid) AND e.em >= :entrou
  AND coalesce(e.permissao, CASE e.tipo ${Object.entries(TIPOS.empresa).filter(([, t]) => t.permissao).map(([k, t]) => `WHEN '${k}' THEN '${t.permissao}'`).join(" ")} END, 'x') IN (:poderes)))
  AND e.em > :desde AND e.no_sino AND (NOT :soFixos OR e.modelo IN (:fixos)) AND e.tipo NOT IN (:soCelular) AND NOT (e.missao_id IS NOT NULL AND e.tipo IN (:daMissao))`;
const consultar = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const nunca = (lista) => (lista.length ? lista : [""]);
/** `soFixos`: a pessoa desligou o sino. Segurança, dinheiro e dados pessoais continuam nele. */
function filtro(conta, gestor, soFixos = false) {
  const area = AREA[conta.tipo];
  return {
    soFixos, fixos: FIXOS_NO_SINO, conta: conta.id, empresa: gestor?.empresaId ?? null, unidade: gestor?.unidadeId ?? null, entrou: gestor?.aceitoEm ?? new Date(0), poderes: gestor ? ["x", ...poderesDe(gestor)] : [""],
    desde: daqui({ dias: -SINO_DIAS }), soCelular: nunca(SO_CELULAR[area]), daMissao: nunca(DA_MISSAO[area]),
  };
}
/** `href`: a tela que o toque abre, quando o aviso não é de uma missão. */
const telaDe = (area, e) => (!e.missao_id && TIPOS[area][e.tipo]?.caminho ? { href: `/${area}${TIPOS[area][e.tipo].caminho}` } : {});
const ver = (area) => (e) => ({ id: e.id, to: area === "empresa" ? "empresa" : "voce", kind: e.tipo, title: e.titulo, text: e.texto, ...(FIXOS_NO_SINO.includes(e.modelo) && { must: true }), ...(e.missao_id && { mission: e.missao_id }), ...telaDe(area, e), at: momentoEm(e.em, e.fuso ?? FUSO) });

/** Uma página, do mais novo ao mais antigo. `antes`: { em, id } do último da página anterior. */
export async function eventosDe(conta, gestor, { limite = NA_BASE, antes, soFixos } = {}) {
  const linhas = await consultar(`SELECT ${ID} AS id, e.id AS cru, e.tipo, e.modelo, e.titulo, e.texto, e.missao_id, e.em, m.fuso
    FROM eventos e LEFT JOIN missoes m ON m.id = e.missao_id WHERE ${DELE} ${antes ? "AND (e.em, e.id) < (:em, :cru::uuid)" : ""}
    ORDER BY e.em DESC, e.id DESC LIMIT :limite`, { ...filtro(conta, gestor, soFixos), limite: limite + 1, em: antes?.em, cru: antes?.id });
  const pagina = linhas.slice(0, limite), ultimo = pagina.at(-1);
  return { itens: pagina.map(ver(AREA[conta.tipo])), proximo: linhas.length > limite ? { em: ultimo.em, id: ultimo.cru } : null };
}
export async function contarEventos(conta, gestor, soFixos) {
  const [n] = await consultar(`SELECT count(*)::int AS total, count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM avisos_lidos l WHERE l.conta_id = :conta AND l.chave = ${ID}))::int AS novos FROM eventos e WHERE ${DELE}`, filtro(conta, gestor, soFixos));
  return n;
}
export const lidosDe = async (contaId) => (await AvisoLido.findAll({ where: { contaId }, attributes: ["chave"], order: [["em", "DESC"]], limit: 1000, raw: true })).map((l) => l.chave);
/** Para o `base`: `events` no formato do front e `lidos`. `must`: fica mesmo com o sino desligado. O resto do sino a tela monta a partir das missões. */
export async function avisosDe(conta, gestor = null) {
  const [{ itens }, lidos] = await Promise.all([eventosDe(conta, gestor), lidosDe(conta.id)]);
  return { events: itens, lidos };
}
