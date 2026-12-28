import { Op } from "sequelize";
import { contar } from "../../middlewares/limite.js";
import { Autonomo, Cadastro, Codigo, Conta, Empresa, Gestor, sequelize } from "../../models/index.js";
import { AppError, proibido, venceu } from "../../utils/app-error.js";
import { conferirSenha, guardarSenha, indice, resumo, segredo } from "../../utils/cripto.js";
import { nomeDoAparelho } from "../../utils/aparelho.js";
import { momentoPorExtenso } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { marcaDe, marcaNova } from "./aparelho-conhecido.js";
import { abrirJanela, codigoErrado, darPermissao, enviarCodigo, gastarCodigo, gastarJanela, pedidoVale } from "./codigo.service.js";
import { anotarEquipe, anotarLimite, semEsperar } from "./registro-equipe.service.js";
import { confirmarCadastro } from "./registrar.service.js";
import { abrirSessao, encerrarTodas } from "./sessao.service.js";
import { AREA } from "../avisos/avisos.constants.js";
import { tentarEmail } from "../emails/emails.service.js";
import { naCaixa } from "../../providers/email/index.js";

const TIPOS = { autonomo: "autonomo", empresa: "gestor", equipe: "equipe" };
const DO_TIPO = { autonomo: "autonomo", gestor: "empresa", equipe: "equipe" };
const NINGUEM = "00000000-0000-0000-0000-000000000000";
const QUARTO = 900, TENTATIVAS = 10, NO_CONHECIDO = 8;
const pedidos = (tipo) => (tipo ? [TIPOS[tipo]] : Object.values(TIPOS));
/** Quem saiu da equipe não entra mais, e a resposta é a de quem nunca teve conta. As outras áreas entram desativadas, para ver o motivo. */
const contasDe = async (email, tipo) => (await Conta.findAll({ where: { email, excluidaEm: null, tipo: pedidos(tipo) }, order: ["tipo"] })).filter((c) => c.tipo !== "equipe" || c.situacao === "ativa");

/** Para onde a pessoa vai depois de entrar. */
export async function resumoDaConta(conta) {
  const base = { tipo: conta.tipo === "gestor" ? "empresa" : conta.tipo, email: conta.email, situacao: conta.situacao, motivo: conta.motivo };
  if (conta.tipo === "equipe") return { ...base, destino: "area", cadastro: null };
  const [cadastro, dono] = await Promise.all([Cadastro.findByPk(conta.id), conta.tipo === "autonomo" ? Autonomo.findByPk(conta.id) : Gestor.findOne({ where: { contaId: conta.id, removidoEm: null }, include: { model: Empresa, as: "empresa" } })]);
  // Na empresa, quem para é ela; a conta de um gestor também pode parar sozinha.
  const parada = dono?.empresa && conta.situacao === "ativa" ? dono.empresa : conta;
  return { ...base, conta: parada.situacao, contaMotivo: parada.motivo, nome: dono?.nome || "", destino: dono ? "area" : "cadastro", cadastro: dono ? null : cadastro?.status ?? null };
}

/** O navegador que já entrou nesta conta conta à parte: quem erra de fora não o tranca. */
async function contarTentativa(email, { ip, aparelho }) {
  const marca = marcaDe(aparelho, email);
  try {
    await contar(`entrar:${indice(email)}${marca ? `:${resumo(marca)}` : ""}`, marca ? NO_CONHECIDO : TENTATIVAS, QUARTO, "Muitas tentativas. Espere alguns minutos ou recupere a senha.");
  } catch (e) { await anotarLimite(email, ip); throw e; }
}
/**
 * O login é um só, e o papel da conta decide a área. Até o código da equipe ser conferido, nada na resposta conta que ela existe:
 * a senha é conferida uma vez por área, tenha conta ou não, e a equipe responde como qualquer conta com duas etapas.
 */
async function comEstaSenha({ email, senha, tipo }, cliente) {
  await contarTentativa(email, cliente);
  const contas = await contasDe(email, tipo);
  const lidas = await Promise.all(pedidos(tipo).map(async (t) => {
    const c = contas.find((x) => x.tipo === t);
    return { c, certa: await conferirSenha(c?.senhaHash, senha) };
  }));
  const certas = lidas.filter((l) => l.certa).map((l) => l.c), daEquipe = certas.find((c) => c.tipo === "equipe");
  if (!certas.length) {
    await anotarEquipe(contas.find((c) => c.tipo === "equipe"), "falhou", cliente.ip, { etapa: "senha" });
    throw new AppError(401, "senha-incorreta", "E-mail ou senha incorretos.");
  }
  return { certas, daEquipe };
}
/** Para a caixa de entrada: as contas deste e-mail em que a senha vale. Conta as mesmas tentativas de quem entra. */
export const contasDaSenha = async (dados, cliente) => (await comEstaSenha(dados, cliente)).certas;
export async function entrar(dados, cliente) {
  const { certas, daEquipe } = await comEstaSenha(dados, cliente);
  // A mesma pessoa pode ter as duas contas, com a mesma senha: a tela pergunta em qual entrar. A da equipe não entra na pergunta: ela contaria o papel antes do código.
  if (certas.length > 1 && !daEquipe) return { resposta: { escolher: certas.map((c) => DO_TIPO[c.tipo]) } };
  const conta = daEquipe ?? certas[0];
  // [PROVISÓRIO] Sem servidor de e-mail, o código cairia na caixa de entrada, que abre com esta mesma senha: não protege nada, e só atrapalha.
  // Com EMAIL_MODO=smtp ele volta sozinho. Quem ainda não confirmou o e-mail continua confirmando.
  if (!conta.emailConfirmadoEm || ((daEquipe || conta.duasEtapas) && !naCaixa())) {
    const uso = daEquipe || conta.emailConfirmadoEm ? "duasEtapas" : "cadastro";
    const pedido = segredo();
    await enviarCodigo(conta, uso, { pedido });
    return { pedido, resposta: uso === "cadastro" ? { confirmarEmail: true } : { duasEtapas: true } };
  }
  return abrir(conta, cliente);
}
/** Saiu da empresa: a conta existe, mas não há área nem cadastro para abrir. */
async function exigirEmpresa(conta) {
  if (conta.tipo !== "gestor" || conta.exclusaoPedidaEm) return;
  const [dentro, cadastro] = await Promise.all([Gestor.count({ where: { contaId: conta.id, removidoEm: null } }), Cadastro.findByPk(conta.id, { attributes: ["status"] })]);
  if (!dentro && (!cadastro || cadastro.status === "concluido")) throw proibido("Você não tem mais acesso a esta empresa. Se foi engano, peça outro convite a quem cuida da conta.", "sem-empresa");
}
export async function abrir(conta, cliente) {
  await exigirEmpresa(conta);
  const { token, sessao } = await abrirSessao(conta, cliente);
  await anotarEquipe(conta, "entrar", cliente.ip, { aparelho: nomeDoAparelho(sessao) });
  // Para a equipe, o aviso não desliga.
  if (conta.tipo === "equipe" || conta.preferencias.novoAcesso !== false) await tentarEmail(conta.email, "novo-acesso", { area: AREA[conta.tipo], aparelho: nomeDoAparelho(sessao), quando: momentoPorExtenso(agora()) }, { conta: conta.id });
  return { token, tipoConta: conta.tipo, aparelho: marcaNova(conta.email), resposta: await resumoDaConta(conta) };
}

/** A resposta é a mesma, exista ou não a conta. Na senha nova ninguém espera o envio: a demora também contaria. */
export async function pedirCodigo({ email, uso, tipo }, pedido) {
  const contas = await contasDe(email, tipo);
  if (uso === "senha") {
    await abrirJanela(email);
    await semEsperar(async () => {
      for (const conta of contas.filter((c) => c.emailConfirmadoEm)) await enviarCodigo(conta, uso).catch((e) => { if (!(e instanceof AppError)) throw e; });
    });
    return { reenviarEm: 30 };
  }
  for (const conta of contas) if (await pedidoVale(conta.id, uso, pedido)) await enviarCodigo(conta, uso, { pedido });
  return { reenviarEm: 30 };
}

/** Quais contas este navegador pode confirmar. Sem o pedido certo, responde "incorreto" e não gasta a tentativa de quem começou. */
async function aConfirmar({ email, uso, tipo }, pedido) {
  const contas = (await contasDe(email, tipo)).filter((c) => uso !== "cadastro" || (c.tipo !== "equipe" && !c.emailConfirmadoEm));
  // Uma conferência por área, tenha conta ou não: a consulta a mais aparecia na demora.
  if (uso === "senha") return pedidos(tipo).map((t) => contas.find((c) => c.tipo === t) ?? { id: NINGUEM });
  const valem = await Promise.all(contas.map((c) => pedidoVale(c.id, uso, pedido)));
  return contas.filter((_, i) => valem[i]);
}
export async function conferirCodigo({ email, uso, code, tipo }, pedido, cliente) {
  if (uso === "senha") await gastarJanela(email);
  const contas = await aConfirmar({ email, uso, tipo }, pedido);
  let conta, gasto, falha = codigoErrado(), vencidos = 0;
  for (const c of contas) {
    try { gasto = await gastarCodigo(c.id, uso, code, pedido); conta = c; break; } catch (e) { if (!(e instanceof AppError)) throw e; if (e.statusCode === 410) vencidos++; if (vencidos === contas.length && uso !== "senha") falha = e; }
  }
  if (!conta) {
    await anotarEquipe(contas.find((c) => c.tipo === "equipe"), "falhou", cliente.ip, { etapa: "codigo", uso });
    throw falha;
  }
  if (uso === "senha") return { resposta: { permissao: await darPermissao(gasto.id) } };
  if (uso === "cadastro") await confirmarCadastro(conta);
  return abrir(conta, cliente);
}

/** Não abre sessão: quem trocou a senha entra de novo, e a equipe passa pelo código. */
export async function trocarSenha({ permissao, senha }, ip) {
  const senhaHash = await guardarSenha(senha);
  const contaId = await sequelize.transaction(async (transaction) => {
    const passe = await Codigo.findOne({ where: { permissaoHash: resumo(permissao), permissaoVenceEm: { [Op.gt]: agora() } }, lock: true, transaction });
    if (!passe) throw venceu("permissao-venceu", "O tempo acabou. Peça um código novo.");
    await Conta.update({ senhaHash }, { where: { id: passe.contaId }, transaction });
    await encerrarTodas(passe.contaId, { transaction });
    await passe.destroy({ transaction });
    return passe.contaId;
  });
  const conta = await Conta.findByPk(contaId);
  await anotarEquipe(conta, "senha-trocada", ip);
  await tentarEmail(conta.email, "senha-mudou", {}, { conta: conta.id });
}
