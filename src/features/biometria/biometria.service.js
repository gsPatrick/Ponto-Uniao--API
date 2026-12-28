import { Auditoria, ChaveAcesso, sequelize } from "../../models/index.js";
import { CHAVES_MAX, SESSAO_NOVA_MIN } from "../../config/regras.js";
import { conferirNova, opcoesCriar } from "../../providers/chaves/index.js";
import { conflito, invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { aparelhoDe } from "../../utils/aparelho.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { gastarDesafio, guardarDesafio } from "./desafio.service.js";
import { AREA } from "../avisos/avisos.constants.js";
import { tentarEmail } from "../emails/emails.service.js";

const paraTela = (c) => ({ id: c.id, credencial: c.credencial, nome: c.nome, sincronizada: c.sincronizada, desde: c.criadoEm, usadaEm: c.usadaEm });
const chavesDe = (contaId) => ChaveAcesso.findAll({ where: { contaId }, order: [["criadoEm", "DESC"]] });

export const listar = async (conta) => (await chavesDe(conta.id)).map(paraTela);

/** Quem acabou de entrar não repete a senha. Sessão antiga repete: pode ser um celular esquecido aberto. */
async function confirmarPessoa(conta, sessao, senha) {
  if (senha) return exigirSenha(conta, senha);
  if (agora() - sessao.criadoEm > SESSAO_NOVA_MIN * 6e4) throw naoPermitido("confirme-senha", "Digite a sua senha para continuar.", { campo: "senha" });
}
export async function pedirNova(conta, sessao, { senha, nome }) {
  await confirmarPessoa(conta, sessao, senha);
  const chaves = await chavesDe(conta.id);
  if (chaves.length >= CHAVES_MAX) throw naoPermitido("limite", `Você já tem ${CHAVES_MAX} aparelhos. Remova um para continuar.`);
  // A mesma pessoa pode ter conta de autônomo e de empresa: o nome separa as duas na lista do aparelho.
  const usuario = conta.tipo === "autonomo" ? conta.email : `${conta.email} (${conta.tipo === "gestor" ? "empresa" : "equipe"})`;
  const opcoes = await opcoesCriar({ contaId: conta.id, usuario, nome: nome || conta.email, chaves });
  return { desafio: await guardarDesafio("criar", opcoes.challenge, conta.id), opcoes };
}
export async function guardarNova(conta, { desafio, resposta }, { ip, userAgent }) {
  const pergunta = await gastarDesafio(desafio, "criar", conta.id);
  const nova = await conferirNova(resposta, pergunta).catch((e) => { log.warn({ motivo: e.message }, "chave nova recusada"); return null; });
  if (!nova) throw invalido("chave-recusada", "Não conseguimos confirmar este aparelho. Tente de novo.");
  let chave;
  try {
    chave = await sequelize.transaction(async (transaction) => {
      const c = await ChaveAcesso.create({ contaId: conta.id, ...nova, nome: aparelhoDe(userAgent).aparelho }, { transaction });
      await Auditoria.create({ contaId: conta.id, acao: "biometria.ligar", alvo: c.id, ip }, { transaction });
      return c;
    });
  } catch (e) {
    if (e.name === "SequelizeUniqueConstraintError") throw conflito("chave-repetida", "Este aparelho já está ligado.");
    throw e;
  }
  await tentarEmail(conta.email, "rosto-ou-digital", { area: AREA[conta.tipo], aparelho: chave.nome }, { conta: conta.id });
  return paraTela(chave);
}
export async function remover(conta, sessao, id, senha, ip) {
  await confirmarPessoa(conta, sessao, senha);
  if (!(await ChaveAcesso.destroy({ where: { id, contaId: conta.id } }))) throw naoExiste("Este aparelho já foi removido.");
  await Auditoria.create({ contaId: conta.id, acao: "biometria.desligar", alvo: id, ip });
}
