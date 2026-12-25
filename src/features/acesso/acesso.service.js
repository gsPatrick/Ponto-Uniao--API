import { Op } from "sequelize";
import { contar } from "../../middlewares/limite.js";
import { Autonomo, Cadastro, Codigo, Conta, Empresa, Gestor, sequelize } from "../../models/index.js";
import { AppError, proibido, venceu } from "../../utils/app-error.js";
import { conferirSenha, guardarSenha, indice, resumo, segredo } from "../../utils/cripto.js";
import { nomeDoAparelho } from "../../utils/aparelho.js";
import { momentoPorExtenso } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { codigoErrado, darPermissao, enviarCodigo, gastarCodigo, pedidoVale } from "./codigo.service.js";
import { confirmarCadastro } from "./registrar.service.js";
import { abrirSessao, encerrarTodas } from "./sessao.service.js";
import { AREA } from "../avisos/avisos.constants.js";
import { tentarEmail } from "../emails/emails.service.js";

const TIPOS = { autonomo: "autonomo", empresa: "gestor", equipe: "equipe" };
const DO_TIPO = { autonomo: "autonomo", gestor: "empresa", equipe: "equipe" };
const QUARTO = 900;
/** A equipe só é encontrada quando pedida: o login comum nunca cai nela. */
const contasDe = (email, tipo) => Conta.findAll({ where: { email, excluidaEm: null, tipo: tipo ? TIPOS[tipo] : { [Op.ne]: "equipe" } }, order: ["tipo"] });

/** Para onde a pessoa vai depois de entrar. */
export async function resumoDaConta(conta) {
  const base = { tipo: conta.tipo === "gestor" ? "empresa" : conta.tipo, email: conta.email, situacao: conta.situacao, motivo: conta.motivo };
  if (conta.tipo === "equipe") return { ...base, destino: "area", cadastro: null };
  const [cadastro, dono] = await Promise.all([Cadastro.findByPk(conta.id), conta.tipo === "autonomo" ? Autonomo.findByPk(conta.id) : Gestor.findOne({ where: { contaId: conta.id, removidoEm: null }, include: { model: Empresa, as: "empresa" } })]);
  // Na empresa, quem para é ela; a conta de um gestor também pode parar sozinha.
  const parada = dono?.empresa && conta.situacao === "ativa" ? dono.empresa : conta;
  return { ...base, conta: parada.situacao, contaMotivo: parada.motivo, nome: dono?.nome || "", destino: dono ? "area" : "cadastro", cadastro: dono ? null : cadastro?.status ?? null };
}

export async function entrar({ email, senha, tipo }, cliente) {
  await contar(`entrar:${indice(email)}`, 10, QUARTO, "Muitas tentativas. Espere alguns minutos ou recupere a senha.");
  const contas = await contasDe(email, tipo);
  const certas = [];
  for (const c of contas.length ? contas : [null]) if (await conferirSenha(c?.senhaHash, senha) && c) certas.push(c);
  const [conta] = certas;
  if (!conta) throw new AppError(401, "senha-incorreta", "E-mail ou senha incorretos.");
  // A mesma pessoa pode ter as duas contas, com a mesma senha: a tela pergunta em qual entrar.
  if (certas.length > 1) return { resposta: { escolher: certas.map((c) => DO_TIPO[c.tipo]) } };
  if (!conta.emailConfirmadoEm || conta.duasEtapas) {
    const uso = conta.emailConfirmadoEm ? "duasEtapas" : "cadastro";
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
  if (conta.preferencias.novoAcesso !== false) await tentarEmail(conta.email, "novo-acesso", { area: AREA[conta.tipo], aparelho: nomeDoAparelho(sessao), quando: momentoPorExtenso(agora()) });
  return { token, tipoConta: conta.tipo, resposta: await resumoDaConta(conta) };
}

/** A resposta é a mesma, exista ou não a conta. */
export async function pedirCodigo({ email, uso, tipo }, pedido) {
  const contas = await contasDe(email, tipo);
  for (const conta of contas) {
    if (uso === "senha" ? !conta.emailConfirmadoEm : !(await pedidoVale(conta.id, uso, pedido))) continue;
    await enviarCodigo(conta, uso, { pedido: uso === "senha" ? undefined : pedido }).catch((e) => { if (uso !== "senha") throw e; });
  }
  return { reenviarEm: 30 };
}

export async function conferirCodigo({ email, uso, code, tipo }, pedido, cliente) {
  const contas = (await contasDe(email, tipo)).filter((c) => uso !== "cadastro" || !c.emailConfirmadoEm);
  let conta, gasto, falha = codigoErrado(), vencidos = 0;
  for (const c of contas) {
    try { gasto = await gastarCodigo(c.id, uso, code, pedido); conta = c; break; } catch (e) { if (!(e instanceof AppError)) throw e; if (e.statusCode === 410) vencidos++; if (vencidos === contas.length) falha = e; }
  }
  if (!conta) throw falha;
  if (uso === "senha") return { resposta: { permissao: await darPermissao(gasto.id) } };
  if (uso === "cadastro") await confirmarCadastro(conta);
  return abrir(conta, cliente);
}

export async function trocarSenha({ permissao, senha }) {
  const senhaHash = await guardarSenha(senha);
  const contaId = await sequelize.transaction(async (transaction) => {
    const passe = await Codigo.findOne({ where: { permissaoHash: resumo(permissao), permissaoVenceEm: { [Op.gt]: agora() } }, lock: true, transaction });
    if (!passe) throw venceu("permissao-venceu", "O tempo acabou. Peça um código novo.");
    await Conta.update({ senhaHash }, { where: { id: passe.contaId }, transaction });
    await encerrarTodas(passe.contaId, { transaction });
    await passe.destroy({ transaction });
    return passe.contaId;
  });
  await tentarEmail((await Conta.findByPk(contaId)).email, "senha-mudou");
}
