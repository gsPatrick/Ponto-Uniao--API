import { Op } from "sequelize";
import { SESSAO_TOQUE_MIN } from "../../config/regras.js";
import { Conta, Sessao, Suspensao } from "../../models/index.js";
import { aparelhoDe } from "../../utils/aparelho.js";
import { resumo, segredo } from "../../utils/cripto.js";
import { proibido } from "../../utils/app-error.js";
import { enviouSobAlerta } from "../alertas/alertas.service.js";
import { diaMes } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { sessaoVale } from "../../utils/sessao-vale.js";

/** Pediu para excluir enquanto estava suspensa: só chega aqui quem acertou a senha, então pode ver a data. */
async function inativada(conta) {
  const s = conta.situacao === "ativa" && !(await enviouSobAlerta(conta.id)) && await Suspensao.findOne({ where: { contaId: conta.id, encerradaEm: null }, order: [["ate", "DESC"]] });
  return proibido(s ? `Sua conta está suspensa até ${diaMes(s.ate)} e foi inativada a seu pedido. Depois dessa data, apagamos os seus dados.` : "Sua conta foi inativada a seu pedido e está em análise. Fale com o suporte.", "conta-suspensa");
}
/** O banco guarda só o resumo do token: quem ler o banco não entra na conta de ninguém. */
export async function abrirSessao(conta, { ip, userAgent }) {
  if (conta.exclusaoPedidaEm) throw await inativada(conta);
  const token = segredo();
  const sessao = await Sessao.create({ contaId: conta.id, tipo: conta.tipo, tokenHash: resumo(token), ip, ...aparelhoDe(userAgent), ultimoAcesso: agora(), criadoEm: agora() });
  return { token, sessao };
}
export async function lerSessao(token) {
  const sessao = await Sessao.findOne({
    where: { tokenHash: resumo(token), encerradaEm: null },
    include: { model: Conta, as: "conta", required: true, where: { excluidaEm: null, exclusaoPedidaEm: null } },
  });
  if (!sessao || !sessaoVale(sessao, sessao.conta.tipo)) return null;
  if (agora() - sessao.ultimoAcesso > SESSAO_TOQUE_MIN * 6e4) await sessao.update({ ultimoAcesso: agora() });
  return sessao;
}
export const encerrarSessao = (sessao) => sessao.update({ encerradaEm: agora() });
export const encerrarTodas = (contaId, { menos, transaction } = {}) =>
  Sessao.update({ encerradaEm: agora() }, { where: { contaId, encerradaEm: null, ...(menos && { id: { [Op.ne]: menos } }) }, transaction });
