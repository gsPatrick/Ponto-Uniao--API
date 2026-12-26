/** A equipe segura um ganho com motivo, libera ou desconta. Sempre na fila da carteira da pessoa. */
import { Auditoria, Empresa, Ganho, Missao, Repasse, Retencao, sequelize } from "../../models/index.js";
import { funcao } from "../../config/funcoes.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contem, palavras, semAcentoSql } from "../../utils/busca.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaCurto, diaEm } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { consulta, ganhoTela } from "../ganhos/ganhos-lista.service.js";
import { travarCarteira } from "../pagamentos/pix.service.js";

const DE = "FROM ganhos g JOIN missoes m ON m.id = g.missao_id JOIN empresas e ON e.id = m.empresa_id JOIN autonomos a ON a.conta_id = g.conta_id";
const CAMPOS = "g.missao_id AS missao, g.centavos, m.funcao, m.dia, e.nome AS loja, a.nome, g.conta_id AS conta";
export async function ganhosDe({ conta, limite, cursor }) {
  const linhas = await consulta(`SELECT g.id AS ganho, ${CAMPOS}, r.situacao AS pix, x.id AS retido, count(*) OVER () AS total ${DE} LEFT JOIN repasses r ON r.id = g.repasse_id
    LEFT JOIN retencoes x ON x.ganho_id = g.id AND x.situacao IN ('analise','contestado') WHERE g.conta_id = :conta ORDER BY m.inicio_em DESC, g.id LIMIT :limite OFFSET :cursor`, { conta, limite, cursor });
  return emPartes(linhas.map((l) => ({ ...ganhoTela(l), ganho: l.ganho, pix: l.pix, retido: l.retido })), linhas[0]?.total ?? 0, { limite, cursor });
}
const SITUACOES = { abertos: "x.situacao IN ('analise','contestado')", fechados: "x.situacao NOT IN ('analise','contestado')", todos: "true" };
/** O que a auditoria guardou da retenção: o desconto grava por cima do motivo de reter e do valor, e quem olha depois precisa dos dois. */
const daAuditoria = (acoes, campo) => `(SELECT a.detalhe->>'${campo}' FROM auditoria a WHERE a.alvo = x.id::text AND a.acao IN (${acoes.map((a) => `'${a}'`).join(",")}) ORDER BY a.id DESC LIMIT 1)`;
/** `valor` é o da missão antes do desconto; `ficou`, o que foi ou vai para a pessoa. `soma`, `ficaram` e `pessoas` são do filtro inteiro. */
export async function listarRetidos({ situacao, busca = "", limite, cursor }) {
  const valores = { situacao, limite, cursor };
  const nomes = palavras(busca).map((p, i) => { valores[`p${i}`] = contem(p); return `AND ${semAcentoSql("a.nome || ' ' || e.nome")} LIKE :p${i}`; }).join(" ");
  const BASE = `SELECT x.*, ${CAMPOS}, m.inicio_min, m.valor_hora_centavos AS hora, ${daAuditoria(["retido.reter"], "motivo")} AS motivo_de_reter, coalesce(${daAuditoria(["retido.descontar", "retido.liberar"], "antes")}::bigint, g.centavos) AS antes, coalesce(${daAuditoria(["retido.descontar"], "desconto")}::bigint, 0) AS desconto
    ${DE} JOIN retencoes x ON x.ganho_id = g.id WHERE ${SITUACOES[situacao] ?? "x.situacao = :situacao"} ${nomes}`;
  const [linhas, [conta]] = await Promise.all([
    consulta(`${BASE} ORDER BY ${situacao === "fechados" ? "x.resolvida_em DESC" : "x.criado_em"}, x.id LIMIT :limite OFFSET :cursor`, valores),
    consulta(`SELECT count(*)::int AS total, coalesce(sum(antes), 0)::bigint AS soma, coalesce(sum(antes - desconto), 0)::bigint AS ficaram, count(DISTINCT conta)::int AS pessoas FROM (${BASE}) y`, valores),
  ]);
  const fotos = await fotosParaEquipe([...new Set(linhas.map((l) => l.conta))]);
  return { ...emPartes(linhas.map((l) => ({
    id: l.id, conta: l.conta, nome: l.nome, foto: fotos.get(l.conta) ?? "", item: { ...ganhoTela(l), name: funcao(l.funcao)?.nome ?? l.funcao, start: l.inicio_min / 60, hours: l.hora > 0 ? Math.round((l.antes * 60) / l.hora) / 60 : 0 }, valor: reais(l.antes), desconto: reais(l.desconto), ficou: reais(l.antes - l.desconto),
    motivo: l.motivo, motivoDeReter: l.motivo_de_reter ?? l.motivo, ...(l.situacao === "descontado" && { porque: l.motivo }), situacao: l.situacao, texto: l.texto, desde: l.criado_em, fim: l.resolvida_em,
  })), conta.total, { limite, cursor }), soma: reais(conta.soma), ficaram: reais(conta.ficaram), pessoas: conta.pessoas };
}
const contar = (ganho, modelo, chave, transaction) => {
  const { missao: m } = ganho;
  return avisar({ conta: ganho.contaId, modelo, dados: { funcao: funcao(m.funcao).nome, loja: m.empresa.nome, dia: diaCurto(m.dia, diaEm(agora(), m.fuso)) }, chave }, transaction);
};
const COM_MISSAO = { model: Missao, as: "missao", include: { model: Empresa, as: "empresa", attributes: ["nome"] } };
export async function reter(equipe, ganhoId, motivo, ip) {
  const alvo = await Ganho.findByPk(ganhoId, { attributes: ["contaId"] });
  if (!alvo) throw naoExiste("Não encontramos este ganho.");
  return sequelize.transaction(async (transaction) => {
    await travarCarteira(alvo.contaId, transaction);
    const g = await Ganho.findByPk(ganhoId, { include: [COM_MISSAO, { model: Repasse, as: "repasse" }], transaction });
    if (g.repasseId) throw conflito("ja-paga", "Este valor já saiu em um Pix.");
    if (await Retencao.count({ where: { ganhoId, situacao: ["analise", "contestado"] }, transaction })) throw conflito("ja-retido", "Este valor já está retido.");
    const r = await Retencao.create({ ganhoId, motivo, situacao: "analise", texto: "", por: equipe.id }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "retido.reter", alvo: r.id, detalhe: { motivo, centavos: g.centavos }, ip, em: agora() }, { transaction });
    await contar(g, "valor-em-analise", `retido:${r.id}`, transaction);
    return { id: r.id, situacao: r.situacao };
  });
}
/** `desconto` em reais; sem ele, o valor inteiro é liberado. */
export async function resolver(equipe, id, { desconto, motivo }, ip) {
  const alvo = await Retencao.findByPk(id, { include: { model: Ganho, as: "ganho", attributes: ["contaId"] } });
  if (!alvo) throw naoExiste("Não encontramos este valor retido.");
  return sequelize.transaction(async (transaction) => {
    await travarCarteira(alvo.ganho.contaId, transaction);
    const r = await Retencao.findByPk(id, { include: { model: Ganho, as: "ganho", include: COM_MISSAO }, transaction });
    if (!["analise", "contestado"].includes(r.situacao)) throw naoPermitido("ja-respondida", "Outra pessoa da equipe já decidiu este valor.");
    const tira = desconto === undefined ? 0 : paraCentavos(desconto);
    if (tira > r.ganho.centavos) throw naoPermitido("desconto-alto", "O desconto é maior que o valor da missão. Escolha um valor menor.", { campo: "desconto" });
    const antes = r.ganho.centavos;
    if (tira) await r.ganho.update({ centavos: antes - tira }, { transaction });
    await r.update({ situacao: tira ? "descontado" : "liberado", resolvidaEm: agora(), ...(tira && { motivo }) }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: tira ? "retido.descontar" : "retido.liberar", alvo: id, detalhe: { antes, desconto: tira, ...(motivo && { motivo }) }, ip, em: agora() }, { transaction });
    await contar(r.ganho, tira ? "valor-com-desconto" : "valor-liberado", `retido-fim:${id}`, transaction);
    return { id, situacao: r.situacao, valor: reais(antes - tira) };
  });
}
