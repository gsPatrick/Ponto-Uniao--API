import { Op } from "sequelize";
import { DOCUMENTOS_LEGAIS } from "../../config/regras.js";
import { Aceite, Conta, Empresa, Gestor, Unidade, sequelize } from "../../models/index.js";
import { conflito, naoExiste, venceu } from "../../utils/app-error.js";
import { guardarSenha, resumo } from "../../utils/cripto.js";
import { esconderEmail } from "../../utils/documentos.js";
import { agora } from "../../utils/relogio.js";
import { abrirSessao } from "../acesso/sessao.service.js";
import { logosDe } from "../fotos/foto-endereco.service.js";

const situacaoDe = (g) => (!g ? "invalido" : g.aceitoEm ? "usado" : g.removidoEm ? "cancelado" : g.conviteVenceEm <= agora() ? "vencido" : "aberto");
const achar = (token, opcoes) => Gestor.findOne({ where: { conviteHash: resumo(token) }, ...opcoes });

const contaDe = (email, transaction) => Conta.findOne({ where: { tipo: "gestor", email, excluidaEm: null }, transaction });
const saiu = (conta, transaction) => Gestor.count({ where: { contaId: conta.id, removidoEm: { [Op.ne]: null } }, transaction });
/** Um e-mail abre uma empresa só. Quem já tem conta fica sabendo antes de preencher. */
async function jaTemAcesso(email) {
  const conta = await contaDe(email);
  return !!conta?.emailConfirmadoEm && !(await saiu(conta));
}
/** Convite fechado diz só a situação: nada da empresa aparece. */
export async function verConvite(token) {
  const g = await achar(token, { include: [{ model: Empresa, as: "empresa" }, { model: Unidade, as: "unidade" }] });
  const situacao = situacaoDe(g);
  if (situacao !== "aberto") return { situacao };
  const temConta = await jaTemAcesso(g.email);
  const foto = (await logosDe([g.empresaId])).size ? `/v1/fotos/convite/${token}/128` : "";
  return { situacao, foto, empresa: g.empresa.nome, papel: g.papel, unidade: g.unidade?.nome || "", nome: g.nome, email: esconderEmail(g.email), ...(temConta && { temConta }) };
}
const RECUSA = {
  invalido: () => naoExiste("Não achamos este convite."), usado: () => conflito("convite-usado", "Este convite já foi usado."),
  cancelado: () => venceu("convite-cancelado", "Este convite não vale mais."), vencido: () => venceu("convite-vencido", "Este convite venceu. Peça outro a quem convidou você."),
};
/** Quem abriu o convite recebeu o e-mail: ele já conta como confirmado. */
export async function aceitarConvite(token, { nome, senha, aceite }, cliente) {
  const senhaHash = await guardarSenha(senha);
  const conta = await sequelize.transaction(async (transaction) => {
    const g = await achar(token, { lock: true, transaction });
    const situacao = situacaoDe(g);
    if (situacao !== "aberto") throw RECUSA[situacao]();
    const antes = await contaDe(g.email, transaction);
    // Quem saiu de uma empresa pode ser convidado de novo: a conta antiga fecha, e o histórico fica nela.
    const removido = antes && await saiu(antes, transaction);
    if (antes?.emailConfirmadoEm && !removido) throw conflito("email-ocupado", "Este e-mail já tem acesso a uma empresa. Peça o convite em outro e-mail.");
    if (removido) await antes.update({ excluidaEm: agora() }, { transaction });
    else await antes?.destroy({ transaction });
    const nova = await Conta.create({ tipo: "gestor", email: g.email, senhaHash, emailConfirmadoEm: agora(), preferencias: { guia: "dados" } }, { transaction });
    await Aceite.create({ contaId: nova.id, versao: aceite, documentos: DOCUMENTOS_LEGAIS.gestor, ip: cliente.ip }, { transaction });
    await g.update({ contaId: nova.id, nome, aceitoEm: agora() }, { transaction });
    return nova;
  });
  return { conta, ...(await abrirSessao(conta, cliente)) };
}
