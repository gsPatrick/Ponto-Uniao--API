/** A equipe cancela reservas futuras de uma pessoa. O motivo fica só na auditoria: nem a pessoa nem a loja o recebem. */
import { Op } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { Auditoria, Empresa, Missao, Participacao, Unidade } from "../../models/index.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { horario } from "../participacao/missao-textos.service.js";
import { comMissao, EQUIPE } from "../participacao/participacao.service.js";
import { tirarDaMissao } from "./tirar-da-missao.service.js";

const FUTURAS = ["reservada", "confirmada"];
const NAO_DEU = {
  "nao-encontrada": "Não encontramos esta reserva nesta conta.",
  "ja-cancelada": "Esta reserva já foi cancelada.",
  "ja-saiu": "A pessoa já não está nesta missão.",
  "missao-cancelada": "A loja cancelou esta missão.",
  "ja-entrou": "A pessoa já entrou nesta missão.",
  "ja-comecou": "Esta missão já começou.",
  erro: "Não foi possível cancelar agora. Tente de novo.",
};
/** A loja só sabe que o lugar ficou livre: nem quem saiu, nem por quê. */
const AVISOS = { pessoa: "reserva-cancelada", loja: "lugar-livre" };

/** As que ainda dá para cancelar, para a equipe escolher. */
export async function reservasFuturas(contaId, transaction) {
  const linhas = await Participacao.findAll({
    where: { contaId, situacao: FUTURAS }, transaction, order: [[{ model: Missao, as: "missao" }, "inicioEm", "ASC"], ["id", "ASC"]],
    include: { model: Missao, as: "missao", required: true, where: { canceladaEm: null, inicioEm: { [Op.gt]: agora() } }, include: [{ model: Empresa, as: "empresa" }, { model: Unidade, as: "unidade" }] },
  });
  return linhas.map(({ id, situacao, missao: m }) => ({ id, status: situacao, mission: m.id, role: m.funcao, date: m.dia, time: horario(m), name: funcao(m.funcao)?.nome ?? m.funcao, start: m.inicioMin / 60, hours: m.duracaoMin / 60, place: m.empresa.nome, unit: m.unidade.nome, startsAt: m.inicioEm.toISOString() }));
}
function porQueNao(m, p) {
  if (p.situacao === "perdeu" && p.antes === EQUIPE) return "ja-cancelada";
  if (["saiu", "perdeu"].includes(p.situacao)) return "ja-saiu";
  if (m.canceladaEm) return "missao-cancelada";
  if (!FUTURAS.includes(p.situacao)) return "ja-entrou";
  return m.inicioEm <= agora() ? "ja-comecou" : null;
}
/**
 * `reservas`: ids da participação. Cada uma tem a própria transação: a que não deu não derruba as outras.
 * Chame DEPOIS de gravar o alerta e fora daquela transação: aqui a missão é travada antes da pessoa, e ao contrário uma esperaria a outra.
 * Devolve { canceladas: [id], naoDeu: [{ id, motivo, texto }] }.
 */
export async function cancelarReservas(equipe, contaId, { reservas, motivo }, ip) {
  const ids = [...new Set(reservas)];
  const partes = new Map((await Participacao.findAll({ where: { id: ids, contaId }, attributes: ["id", "missaoId"] })).map((p) => [p.id, p.missaoId]));
  const canceladas = [], naoDeu = [];
  for (const id of ids) {
    let porque = "nao-encontrada";
    try {
      if (partes.has(id)) porque = await comMissao(partes.get(id), async (m, transaction) => {
        const p = m.participacoes.find((x) => x.id === id), nao = porQueNao(m, p);
        if (nao) return nao;
        await tirarDaMissao(m, [p], { origem: EQUIPE, acao: "reserva.cancelada", por: equipe.id, avisos: AVISOS, menos: contaId }, transaction);
        await Auditoria.create({ contaId: equipe.id, acao: "reserva.cancelar", alvo: contaId, detalhe: { reserva: id, missao: m.id, motivo }, ip }, { transaction });
        return null;
      });
    } catch (e) { log.error({ motivo: e.message }, "uma reserva não foi cancelada"); porque = "erro"; }
    if (porque) naoDeu.push({ id, motivo: porque, texto: NAO_DEU[porque] }); else canceladas.push(id);
  }
  return { canceladas, naoDeu };
}
