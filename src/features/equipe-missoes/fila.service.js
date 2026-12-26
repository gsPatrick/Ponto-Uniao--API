/** O que espera uma pessoa da equipe, do mais antigo para o mais novo. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { Auditoria, Autonomo, Historico, Missao, Participacao, Suspensao, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { lerMarca, marcar } from "../../utils/cursor.js";
import { agora } from "../../utils/relogio.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { VEZ } from "./faltas.service.js";
import { reais } from "../../utils/horas.js";
import { preverSuspensoes } from "../empresa-missoes/suspensao-da-falta.service.js";
import { paraEmpresa } from "../participacao/missao-formato.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";

const ehMarca = ([quando, id]) => !Number.isNaN(Date.parse(quando)) && /^[0-9a-f-]{36}$/.test(id);
const DE = "FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id JOIN unidades u ON u.id = m.unidade_id JOIN autonomos a ON a.conta_id = p.conta_id";
const FILAS = {
  horas: { id: "p.id", desde: "p.atualizado_em", caso: "p.acerto", de: DE, onde: "p.situacao = 'analise' AND p.acerto->>'stage' = 'revisao' AND m.cancelada_em IS NULL" },
  negadas: { id: "p.id", desde: "p.atualizado_em", caso: "p.negada", de: DE, onde: "p.situacao = 'barrada' AND p.negada->>'stage' = 'revisao' AND m.cancelada_em IS NULL" },
  suspensoes: { id: "s.id", desde: "s.atualizado_em", caso: "s.justificativa", extra: `, s.desde::text AS "on", s.ate::text AS until, s.fim_em, ${VEZ} AS vez`, de: DE.replace("FROM participacoes p", "FROM suspensoes s JOIN participacoes p ON p.id = s.participacao_id"), onde: "s.encerrada_em IS NULL AND jsonb_typeof(s.justificativa) = 'object'" },
};
export async function listarFila(nome, { limite, cursor }) {
  const f = FILAS[nome];
  const depois = lerMarca(cursor, ehMarca);
  const consultar = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT ${f.id} AS id, ${f.desde} AS desde, p.id AS participacao, p.conta_id, p.regra_versao, a.nome, m.taxa_pct, m.id AS missao, m.funcao, m.dia::text AS dia, m.inicio_min, m.duracao_min, m.valor_hora_centavos, e.nome AS empresa, u.nome AS unidade, ${f.caso} AS caso ${f.extra || ""}
      ${f.de} WHERE ${f.onde} ${depois ? `AND (date_trunc('milliseconds', ${f.desde}), ${f.id}) > (CAST(:quando AS timestamptz), CAST(:ultima AS uuid))` : ""} ORDER BY date_trunc('milliseconds', ${f.desde}), ${f.id} LIMIT :mais`, { quando: depois?.[0], ultima: depois?.[1], mais: limite + 1 }),
    consultar(`SELECT count(*)::int AS total ${f.de} WHERE ${f.onde}`),
  ]);
  const pagina = linhas.slice(0, limite);
  const fim = pagina.at(-1);
  // Só a entrada negada ainda pode virar falta: quem decide vê antes o que a pessoa vai perder.
  const previsto = nome === "negadas" ? await preverSuspensoes(pagina.map((l) => ({ participacao: l.participacao, conta: l.conta_id, funcao: l.funcao, versao: l.regra_versao }))) : new Map();
  const fotos = await fotosParaEquipe(pagina.map((l) => l.conta_id));
  return {
    itens: pagina.map((l) => ({
      id: l.id, foto: fotos.get(l.conta_id) ?? "", participacao: l.participacao, desde: l.desde, person: { id: l.conta_id, name: l.nome }, place: l.empresa, unit: l.unidade, caso: l.caso, ...(l.on && { on: l.on, until: l.until, vez: l.vez, suspensao: l.fim_em > agora() ? { ate: l.fim_em } : null }), ...previsto.get(l.participacao),
      mission: { id: l.missao, role: l.funcao, name: funcao(l.funcao).nome, date: l.dia, start: l.inicio_min / 60, hours: l.duracao_min / 60, rate: reais(l.valor_hora_centavos), taxa: l.taxa_pct ?? 0 },
    })),
    proximo: linhas.length > limite ? marcar([new Date(fim.desde).toISOString(), fim.id]) : null, total,
  };
}
/** Os dois lados do caso, com cada mudança: quem, quando e a hora que o celular informou. */
export async function verCaso(equipe, id, ip) {
  const p = await Participacao.findByPk(id, { attributes: ["id", "missaoId", "contaId", "situacao", "negada", "regraVersao"] });
  if (!p) throw naoExiste("Não encontramos este caso.");
  const [missao, historico, suspensoes, autonomo] = await Promise.all([
    Missao.findByPk(p.missaoId, { include: COM_GENTE }), Historico.findAll({ where: { participacaoId: id }, order: [["id", "ASC"]] }),
    Suspensao.findAll({ where: { participacaoId: id }, order: [["criadoEm", "ASC"]] }), Autonomo.findByPk(p.contaId, { attributes: ["nome"] }),
  ]);
  await Auditoria.create({ contaId: equipe.id, acao: "caso.abrir", alvo: id, ip });
  const gestores = new Map((await sequelize.query("SELECT conta_id, nome FROM gestores WHERE empresa_id = :empresa AND conta_id IS NOT NULL", { replacements: { empresa: missao.empresaId }, type: QueryTypes.SELECT })).map((g) => [g.conta_id, g.nome]));
  const lado = (por) => (!por ? "sistema" : por === p.contaId ? "pessoa" : gestores.has(por) ? "loja" : "equipe");
  const espera = p.situacao === "barrada" && p.negada?.stage === "revisao" ? (await preverSuspensoes([{ participacao: id, conta: p.contaId, funcao: missao.funcao, versao: p.regraVersao }])).get(id) : {};
  const { code, ...mission } = paraEmpresa(missao); // o código não ajuda a decidir
  return {
    id, mission, person: { id: p.contaId, name: autonomo?.nome ?? "" }, ...espera,
    historico: historico.map((h) => ({ de: h.de, para: h.para, acao: h.acao, por: lado(h.por), nome: gestores.get(h.por) ?? "", detalhe: h.detalhe, em: h.em, informadoEm: h.informadoEm })),
    suspensoes: suspensoes.map((s) => ({ id: s.id, on: s.desde, until: s.ate, endsAt: s.fimEm, kind: s.motivo, appeal: s.justificativa, encerradaEm: s.encerradaEm, encerradaMotivo: s.encerradaMotivo })),
  };
}
