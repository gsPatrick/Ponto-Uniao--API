/** A equipe segura um ganho com motivo, libera ou desconta. Sempre na fila da carteira da pessoa. */
import { Auditoria, Empresa, Ganho, Missao, Repasse, Retencao, sequelize } from "../../models/index.js";
import { funcao } from "../../config/funcoes.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaCurto, diaEm } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";
import { consulta, ganhoTela } from "../ganhos/ganhos-lista.service.js";
import { travarCarteira } from "../pagamentos/pix.service.js";

const DE = "FROM ganhos g JOIN missoes m ON m.id = g.missao_id JOIN empresas e ON e.id = m.empresa_id JOIN autonomos a ON a.conta_id = g.conta_id";
const CAMPOS = "g.missao_id AS missao, g.centavos, m.funcao, m.dia, e.nome AS loja, a.nome, g.conta_id AS conta";
export async function ganhosDe({ conta, limite, cursor }) {
  const linhas = await consulta(`SELECT g.id AS ganho, ${CAMPOS}, r.situacao AS pix, x.id AS retido, count(*) OVER () AS total ${DE} LEFT JOIN repasses r ON r.id = g.repasse_id
    LEFT JOIN retencoes x ON x.ganho_id = g.id AND x.situacao IN ('analise','contestado') WHERE g.conta_id = :conta ORDER BY m.inicio_em DESC, g.id LIMIT :limite OFFSET :cursor`, { conta, limite, cursor });
  return emPartes(linhas.map((l) => ({ ...ganhoTela(l), ganho: l.ganho, pix: l.pix, retido: l.retido })), linhas[0]?.total ?? 0, { limite, cursor });
}
export async function listarRetidos({ situacao, limite, cursor }) {
  const linhas = await consulta(`SELECT x.*, ${CAMPOS}, count(*) OVER () AS total ${DE} JOIN retencoes x ON x.ganho_id = g.id ${situacao === "abertos" ? "WHERE x.situacao IN ('analise','contestado')" : situacao === "todos" ? "" : "WHERE x.situacao = :situacao"}
    ORDER BY x.criado_em, x.id LIMIT :limite OFFSET :cursor`, { situacao, limite, cursor });
  return emPartes(linhas.map((l) => ({ id: l.id, conta: l.conta, nome: l.nome, item: ganhoTela(l), motivo: l.motivo, situacao: l.situacao, texto: l.texto, desde: l.criado_em, fim: l.resolvida_em })), linhas[0]?.total ?? 0, { limite, cursor });
}
const contar = (ganho, tipo, titulo, texto, chave, transaction) => {
  const { missao: m } = ganho;
  return avisar({ conta: ganho.contaId, tipo, titulo, texto: `${funcao(m.funcao).nome}, ${m.empresa.nome}, ${diaCurto(m.dia, diaEm(agora(), m.fuso))}. ${texto}`, chave }, transaction);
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
    await contar(g, "evento", "Valor em análise", "Veja o motivo em Ganhos.", `retido:${r.id}`, transaction);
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
    if (!["analise", "contestado"].includes(r.situacao)) throw naoPermitido("ja-respondida", "Este valor já foi resolvido.");
    const tira = desconto === undefined ? 0 : paraCentavos(desconto);
    if (tira > r.ganho.centavos) throw naoPermitido("desconto-alto", "O desconto é maior que o valor.", { campo: "desconto" });
    const antes = r.ganho.centavos;
    if (tira) await r.ganho.update({ centavos: antes - tira }, { transaction });
    await r.update({ situacao: tira ? "descontado" : "liberado", resolvidaEm: agora(), ...(tira && { motivo }) }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: tira ? "retido.descontar" : "retido.liberar", alvo: id, detalhe: { antes, desconto: tira, ...(motivo && { motivo }) }, ip, em: agora() }, { transaction });
    await contar(r.ganho, "evento", tira ? "Análise terminada" : "Valor liberado", tira ? "Houve desconto. Veja o motivo em Ganhos." : "Ele volta para o próximo Pix.", `retido-fim:${id}`, transaction);
    return { id, situacao: r.situacao, valor: reais(antes - tira) };
  });
}
