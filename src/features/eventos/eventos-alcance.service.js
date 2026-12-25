/** Quem pode saber de cada mudança. Na dúvida, não recebe. */
import { Op } from "sequelize";
import { SESSAO_DIAS } from "../../config/regras.js";
import { Conta, Gestor, Sessao } from "../../models/index.js";
import { daqui } from "../../utils/relogio.js";
import { gestorVe } from "../avisos/avisos-regras.service.js";
import { VAI_JUNTO } from "./eventos.constants.js";

export const gestoresDe = async (contas) => new Map((await Gestor.findAll({ where: { contaId: contas, removidoEm: null } })).map((g) => [g.contaId, g]));

export function podeSaber({ conta, gestor }, m) {
  if (m.conta === conta.id || m.contas?.includes(conta.id)) return true;
  if (!m.empresa || !gestor) return false;
  // Mudança sem unidade é da empresa inteira (nome, pessoas): interessa a todos. Aviso sem unidade, só a quem cuida de todas.
  return gestorVe(gestor, { empresaId: m.empresa, unidadeId: m.unidade ?? (m.evento ? null : gestor.unidadeId), permissao: m.permissao });
}
/** `aviso`: chegou algo no sino. Nada do conteúdo vai aqui: a tela busca com a própria permissão. */
export const oQueVai = (m) => ({ ...Object.fromEntries(VAI_JUNTO.filter((k) => m[k]).map((k) => [k, m[k]])), aviso: !!m.evento });

/** Uma consulta para todas as sessões abertas: devolve só as que ainda valem. */
export async function sessoesQueValem(ids) {
  const sessoes = await Sessao.findAll({
    where: { id: ids, encerradaEm: null, ultimoAcesso: { [Op.gt]: daqui({ dias: -SESSAO_DIAS }) } }, attributes: ["id"],
    include: { model: Conta, as: "conta", required: true, attributes: [], where: { excluidaEm: null, situacao: "ativa" } },
  });
  return new Set(sessoes.map((s) => s.id));
}
