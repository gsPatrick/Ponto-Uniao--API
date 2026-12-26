import { randomUUID } from "node:crypto";
import { Gestor } from "../../models/index.js";
import { conflito, invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { encerrarTodas } from "../acesso/sessao.service.js";
import { travarUnidades } from "../alertas/alertas.service.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { enderecoAberto, enderecoDoConvite, enviarConvite, novoConvite } from "../convites/convites-criar.service.js";
import { regrasAgora } from "../regras/regras-ler.service.js";
import { comConta, verGestor } from "./empresa-base.service.js";
import { comEmpresa } from "./empresa-dados.service.js";
import { achar as acharUnidade } from "./empresa-unidades.service.js";

const daEmpresa = (empresaId, transaction) => Gestor.findAll({ where: { empresaId, removidoEm: null }, include: comConta, transaction });
const vale = (g) => g.papel === "dono" && g.aceitoEm && g.conta && !g.conta.excluidaEm && !g.conta.exclusaoPedidaEm && g.conta.situacao === "ativa";
/** Sempre resta um Responsável ativo. Convite pendente, conta parada ou de saída não contam. Chamar com a empresa travada. */
export async function exigirOutroDono(empresaId, gestorId, transaction) {
  if (!(await daEmpresa(empresaId, transaction)).some((g) => g.id !== gestorId && vale(g))) throw naoPermitido("unico-responsavel", "É a única pessoa com este papel, então não dá para remover nem trocar. Antes, torne outro gestor Responsável.");
}
/** Com transação, trava a linha: aceitar o convite e cancelar ao mesmo tempo entram em fila. */
async function achar(empresaId, id, transaction) {
  if (transaction) await Gestor.findByPk(id, { attributes: ["id"], lock: true, transaction });
  const g = (await daEmpresa(empresaId, transaction)).find((x) => x.id === id);
  if (!g) throw naoExiste("Não encontramos este gestor.");
  return g;
}
async function emailLivre(empresaId, email, menos, transaction) {
  if ((await daEmpresa(empresaId, transaction)).some((g) => g.id !== menos && [g.email, g.conta?.email].includes(email))) throw conflito("email-repetido", "Este e-mail já tem acesso.", { campo: "email" });
}
/** O prazo é o da regra deste instante e fica gravado no convite: trocar a regra depois não muda quem já foi convidado. */
const conviteAgora = async (id, envio, transaction) => novoConvite(id, envio, (await regrasAgora(transaction)).valores);
/** Quem acabou de convidar já recebe o endereço para copiar. */
const comLink = (gestor, token) => ({ ...verGestor(gestor), link: enderecoDoConvite(token) });
/** O endereço de novo, para copiar. Só enquanto abre. Fica fora da base, que é guardada no aparelho: ele vale como uma senha. */
export async function verConvite(empresaId, id) {
  const g = await achar(empresaId, id), link = enderecoAberto(g);
  return { link, conviteVenceEm: g.aceitoEm ? null : g.conviteVenceEm };
}

export async function convidar(req, { nome, email, papel, unidade }) {
  let token;
  const gestor = await comEmpresa(req, "gestor.convidar", async (empresa, transaction) => {
    const novoId = randomUUID(), { campos, ...novo } = await conviteAgora(novoId, 0, transaction); token = novo.token;
    await emailLivre(empresa.id, email, null, transaction);
    if (unidade) await acharUnidade(empresa.id, unidade, transaction);
    const g = await Gestor.create({ id: novoId, empresaId: empresa.id, nome, email, papel, unidadeId: unidade || null, ...campos }, { transaction });
    return { resposta: g, alvo: g.id, detalhe: { papel, unidade } };
  });
  await enviarConvite({ gestor, token, empresa: req.empresa });
  return comLink(gestor, token);
}
export async function reenviar(req, id) {
  let token;
  const gestor = await comEmpresa(req, "gestor.reenviar", async (empresa, transaction) => {
    const g = await achar(empresa.id, id, transaction);
    if (g.aceitoEm) throw naoPermitido("convite-usado", "Esta pessoa já entrou.");
    const { campos, ...novo } = await conviteAgora(id, g.conviteEnvio, transaction); token = novo.token;
    return { resposta: await g.update(campos, { transaction }), alvo: id };
  });
  await enviarConvite({ gestor, token, empresa: req.empresa });
  return comLink(gestor, token);
}
export async function editarGestor(req, id, { nome, email, papel, unidade }) {
  const { gestor, convite } = await comEmpresa(req, "gestor.editar", async (empresa, transaction) => {
    const g = await achar(empresa.id, id, transaction);
    const antes = { papel: g.papel, unidade: g.unidadeId ?? "" };
    const trocaEmail = email !== undefined && email !== verGestor(g).email;
    // Trocar o e-mail de quem já entrou seria trocar o acesso da pessoa.
    if (trocaEmail && g.aceitoEm) throw naoPermitido("email-da-pessoa", "Só a própria pessoa muda o e-mail com que entra, em Configurações.", { campo: "email" });
    if (trocaEmail) await emailLivre(empresa.id, email, id, transaction);
    if (papel === "dono" && !g.aceitoEm) throw naoPermitido("ainda-nao-entrou", "Só quem já entrou pode virar Responsável.", { campo: "papel" });
    if (g.papel === "dono" && papel && papel !== "dono") await exigirOutroDono(empresa.id, id, transaction);
    if (unidade) await acharUnidade(empresa.id, unidade, transaction);
    const convite = trocaEmail ? await conviteAgora(id, g.conviteEnvio, transaction) : null;
    const papelFinal = papel ?? g.papel;
    await g.update({ ...(nome && { nome }), ...(convite && { email, ...convite.campos }), papel: papelFinal, ...(papelFinal === "dono" ? { unidadeId: null } : unidade !== undefined && { unidadeId: unidade || null }) }, { transaction });
    return { resposta: { gestor: g, convite }, alvo: id, detalhe: { antes, depois: { papel: g.papel, unidade: g.unidadeId ?? "" }, email: trocaEmail } };
  });
  if (!convite) return verGestor(gestor);
  await enviarConvite({ gestor, token: convite.token, empresa: req.empresa });
  return comLink(gestor, convite.token);
}
/**
 * Tirar o acesso de quem já entrou pede a senha; cancelar um convite, não. Também serve para sair da empresa.
 * É revogação: a linha fica com o nome, porque missões, recargas e a auditoria apontam para ela.
 */
export async function removerGestor(req, id, senha) {
  const alvo = await achar(req.empresa.id, id);
  if (alvo.aceitoEm) {
    if (!senha) throw invalido("dado-invalido", "Digite a sua senha.", { campo: "senha" });
    await exigirSenha(req.conta, senha);
  }
  await comEmpresa(req, "gestor.remover", async (empresa, transaction) => {
    const g = await achar(empresa.id, id, transaction);
    // Aceitou o convite enquanto a tela estava aberta: agora é remoção, e precisa da senha.
    if (g.aceitoEm && !alvo.aceitoEm) throw conflito("ja-entrou", "Esta pessoa acabou de entrar. Atualize e tente de novo.");
    if (g.papel === "dono") await exigirOutroDono(empresa.id, id, transaction);
    if (g.vinculo === "socio") await travarUnidades(empresa.id, transaction); // sem ele, os convidados podem depender da procuração
    await g.update({ removidoEm: agora() }, { transaction });
    if (g.contaId) await encerrarTodas(g.contaId, { transaction });
    return { alvo: id, detalhe: { papel: g.papel, convite: !g.aceitoEm, ...(id === req.gestor.id && { proprio: true }) } };
  });
}
