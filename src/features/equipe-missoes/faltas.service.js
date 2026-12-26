/** As faltas registradas, e o que muda se a equipe desfizer uma. Quem desfaz é empresa-missoes/desfazer-falta.service.js. */
import { Op, QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { Autonomo, Missao, Participacao, Suspensao, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { regraSql } from "../../utils/regra-sql.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { porPessoa } from "../empresa-missoes/agir.service.js";
import { desfazerAte } from "../participacao/missao-formato.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";
import { saldoDe } from "../saldo/saldo-lancar.service.js";

const missaoDe = (l) => ({ id: l.missao, role: l.funcao, name: funcao(l.funcao)?.nome ?? l.funcao, date: l.dia, start: l.inicio_min / 60, hours: l.duracao_min / 60 });
/** Que falta é esta entre as da janela da regra, em qualquer empresa. A conta de `horasDaFalta`, dentro do banco: é ela que diz quanto a pessoa fica sem reservar. */
export const VEZ = `(SELECT count(*)::int FROM participacoes o JOIN missoes n ON n.id = o.missao_id WHERE o.conta_id = p.conta_id AND o.situacao = 'falta' AND (o.id = p.id OR (coalesce(o.falta_em, n.fim_em) <= coalesce(p.falta_em, m.fim_em)
  AND n.inicio_em > coalesce(p.falta_em, m.fim_em) - ${regraSql("FALTAS_JANELA_DIAS", "p.regra_versao")} * interval '1 day')))`;
/** `vez`: que falta recente é esta. `suspensao`: a desta falta, se ainda vale. `justificativa`: o id em /missoes/suspensoes, se espera a equipe. */
export async function listarFaltas({ conta, empresa, busca, limite, cursor }) {
  const valores = { conta, empresa, limite, cursor, agora: agora() }, onde = ["p.situacao = 'falta'", "m.cancelada_em IS NULL", conta && "p.conta_id = :conta", empresa && "m.empresa_id = :empresa"].filter(Boolean);
  palavras(busca).forEach((p, i) => { valores[`p${i}`] = contem(p); onde.push(`(${semAcentoSql("a.nome")} LIKE :p${i} OR ${semAcentoSql("e.nome")} LIKE :p${i} OR ${semAcentoSql("u.nome")} LIKE :p${i})`); });
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT });
  const DE = `FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id JOIN unidades u ON u.id = m.unidade_id JOIN autonomos a ON a.conta_id = p.conta_id WHERE ${onde.join(" AND ")}`;
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT v.fim_em AS suspensa, v.justificativa, v.vale, ${VEZ} AS vez, p.id, p.conta_id, a.nome, coalesce(p.falta_em, m.fim_em) AS falta_em, m.id AS missao, m.funcao, m.dia::text AS dia, m.inicio_min, m.duracao_min, e.nome AS empresa, u.nome AS unidade ${DE.replace("WHERE", "LEFT JOIN LATERAL (SELECT s.fim_em, CASE WHEN jsonb_typeof(s.justificativa) = 'object' THEN s.id END AS justificativa, s.fim_em > :agora AS vale FROM suspensoes s WHERE s.participacao_id = p.id AND s.encerrada_em IS NULL ORDER BY s.fim_em DESC LIMIT 1) v ON true WHERE")} ORDER BY coalesce(p.falta_em, m.fim_em) DESC, p.id LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT count(*)::int AS total ${DE}`),
  ]);
  const fotos = await fotosParaEquipe(linhas.map((l) => l.conta_id));
  return emPartes(linhas.map((l) => ({ foto: fotos.get(l.conta_id) ?? "", vez: l.vez, suspensao: l.vale ? { ate: l.suspensa } : null, justificativa: l.justificativa, id: l.id, person: { id: l.conta_id, name: l.nome }, place: l.empresa, unit: l.unidade, marcadaEm: l.falta_em, mission: missaoDe(l) })), total, { limite, cursor });
}
/** `cobra`: o lugar que a loja volta a pagar, só na missão paga antes. `saldoDepois` pode ficar negativo: a falta sai mesmo assim. */
export async function verFalta(id) {
  const p = await Participacao.findByPk(id);
  if (!p) throw naoExiste("Não encontramos este caso.");
  if (p.situacao !== "falta") throw naoPermitido("situacao", "Esta falta já foi desfeita.");
  const m = await Missao.findByPk(p.missaoId, { include: COM_GENTE });
  const vale = { contaId: p.contaId, encerradaEm: null, fimEm: { [Op.gt]: agora() } };
  const [autonomo, desta, outra] = await Promise.all([Autonomo.findByPk(p.contaId, { attributes: ["nome"] }), Suspensao.findOne({ where: { ...vale, participacaoId: id } }), Suspensao.findOne({ where: { ...vale, participacaoId: { [Op.or]: [{ [Op.ne]: id }, null] } }, order: [["fimEm", "DESC"]] })]);
  const cobra = m.pagaAntes ? porPessoa(m) : 0, saldo = m.pagaAntes ? await saldoDe(m.unidadeId, undefined, m.modo) : null;
  return {
    id, person: { id: p.contaId, name: autonomo?.nome ?? "" }, place: m.empresa.nome, unit: m.unidade.nome, mission: missaoDe({ missao: m.id, funcao: m.funcao, dia: m.dia, inicio_min: m.inicioMin, duracao_min: m.duracaoMin }),
    valorDoLugar: reais(porPessoa(m)), marcadaEm: p.faltaEm ?? m.fimEm, lojaAte: desfazerAte(m, p), podeDesfazer: !m.canceladaEm, volta: p.antes || "confirmada",
    cobra: reais(cobra), saldo: saldo === null ? null : reais(saldo), saldoDepois: saldo === null ? null : reais(saldo - cobra),
    suspensao: desta ? { ate: desta.fimEm } : null, outraSuspensao: outra ? { ate: outra.fimEm } : null,
  };
}
