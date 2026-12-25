/** As faltas registradas, e o que muda se a equipe desfizer uma. Quem desfaz é empresa-missoes/desfazer-falta.service.js. */
import { Op, QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { Autonomo, Missao, Participacao, Suspensao, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { porPessoa } from "../empresa-missoes/agir.service.js";
import { desfazerAte } from "../participacao/missao-formato.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";
import { saldoDe } from "../saldo/saldo-lancar.service.js";

const missaoDe = (l) => ({ id: l.missao, role: l.funcao, name: funcao(l.funcao)?.nome ?? l.funcao, date: l.dia, start: l.inicio_min / 60, hours: l.duracao_min / 60 });
export async function listarFaltas({ conta, empresa, busca, limite, cursor }) {
  const valores = { conta, empresa, limite, cursor }, onde = ["p.situacao = 'falta'", "m.cancelada_em IS NULL", conta && "p.conta_id = :conta", empresa && "m.empresa_id = :empresa"].filter(Boolean);
  palavras(busca).forEach((p, i) => { valores[`p${i}`] = contem(p); onde.push(`(${semAcentoSql("a.nome")} LIKE :p${i} OR ${semAcentoSql("e.nome")} LIKE :p${i} OR ${semAcentoSql("u.nome")} LIKE :p${i})`); });
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT });
  const DE = `FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id JOIN unidades u ON u.id = m.unidade_id JOIN autonomos a ON a.conta_id = p.conta_id WHERE ${onde.join(" AND ")}`;
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT p.id, p.conta_id, a.nome, p.falta_em, m.id AS missao, m.funcao, m.dia::text AS dia, m.inicio_min, m.duracao_min, e.nome AS empresa, u.nome AS unidade ${DE} ORDER BY coalesce(p.falta_em, m.fim_em) DESC, p.id LIMIT :limite OFFSET :cursor`),
    consultar(`SELECT count(*)::int AS total ${DE}`),
  ]);
  return emPartes(linhas.map((l) => ({ id: l.id, person: { id: l.conta_id, name: l.nome }, place: l.empresa, unit: l.unidade, marcadaEm: l.falta_em, mission: missaoDe(l) })), total, { limite, cursor });
}
/** `cobra`: o lugar que a loja volta a pagar, só na missão paga antes. `saldoDepois` pode ficar negativo: a falta sai mesmo assim. */
export async function verFalta(id) {
  const p = await Participacao.findByPk(id);
  if (!p) throw naoExiste("Não encontramos este caso.");
  if (p.situacao !== "falta") throw naoPermitido("situacao", "Esta pessoa não tem falta para desfazer.");
  const m = await Missao.findByPk(p.missaoId, { include: COM_GENTE });
  const vale = { contaId: p.contaId, encerradaEm: null, fimEm: { [Op.gt]: agora() } };
  const [autonomo, desta, outra] = await Promise.all([Autonomo.findByPk(p.contaId, { attributes: ["nome"] }), Suspensao.findOne({ where: { ...vale, participacaoId: id } }), Suspensao.findOne({ where: { ...vale, participacaoId: { [Op.or]: [{ [Op.ne]: id }, null] } }, order: [["fimEm", "DESC"]] })]);
  const cobra = m.pagaAntes ? porPessoa(m) : 0, saldo = m.pagaAntes ? await saldoDe(m.unidadeId, undefined, m.modo) : null;
  return {
    id, person: { id: p.contaId, name: autonomo?.nome ?? "" }, place: m.empresa.nome, unit: m.unidade.nome, mission: missaoDe({ missao: m.id, funcao: m.funcao, dia: m.dia, inicio_min: m.inicioMin, duracao_min: m.duracaoMin }),
    marcadaEm: p.faltaEm, lojaAte: desfazerAte(m, p), podeDesfazer: !m.canceladaEm, volta: p.antes || "confirmada",
    cobra: reais(cobra), saldo: saldo === null ? null : reais(saldo), saldoDepois: saldo === null ? null : reais(saldo - cobra),
    suspensao: desta ? { ate: desta.fimEm } : null, outraSuspensao: outra ? { ate: outra.fimEm } : null,
  };
}
