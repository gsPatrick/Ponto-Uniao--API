import { ChaveAcesso, Conta } from "../../models/index.js";
import { conferirUso, opcoesUsar } from "../../providers/chaves/index.js";
import { AppError, naoPermitido } from "../../utils/app-error.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { abrir } from "../acesso/acesso.service.js";
import { anotarEquipe, semEsperar } from "../acesso/registro-equipe.service.js";
import { darPasse, gastarDesafio, guardarDesafio } from "./desafio.service.js";

const TIPO = { autonomo: "autonomo", empresa: "gestor", equipe: "equipe" };
const recusada = () => new AppError(401, "chave-recusada", "Não reconhecemos este aparelho. Entre com a senha.");
/** O front usa este erro para tirar a chave velha da lista do aparelho. */
const semChave = () => new AppError(401, "chave-removida", "Este aparelho foi removido da conta. Entre com a senha.");

/** Confere a assinatura e guarda o novo contador só se ninguém usou a chave no meio. */
async function conferir(chave, resposta, pergunta) {
  const uso = await conferirUso(resposta, pergunta, chave).catch((e) => { log.warn({ motivo: e.message }, "chave recusada"); return null; });
  if (!uso) throw recusada();
  const [n] = await ChaveAcesso.update({ ...uso, usadaEm: agora() }, { where: { id: chave.id, contador: chave.contador } });
  if (!n) throw recusada();
}

export async function pedirEntrada() {
  const opcoes = await opcoesUsar();
  return { desafio: await guardarDesafio("entrar", opcoes.challenge), opcoes };
}
/** Rosto ou digital já são duas provas (o aparelho e a pessoa): não pede o código das duas etapas. */
export async function entrarComChave({ desafio, resposta, tipo }, cliente) {
  const pergunta = await gastarDesafio(desafio, "entrar");
  const chave = await ChaveAcesso.findOne({ where: { credencial: resposta.id } });
  if (!chave) throw semChave();
  const falhou = () => semEsperar(async () => anotarEquipe(await Conta.findByPk(chave.contaId), "falhou", cliente.ip, { etapa: "chave" }));
  await conferir(chave, resposta, pergunta).catch(async (e) => { await falhou(); throw e; });
  const conta = await Conta.findOne({ where: { id: chave.contaId, excluidaEm: null } });
  if (!conta) throw semChave();
  // Só depois de provar quem é: antes disso, a resposta contaria que a conta existe. Sem tipo, o papel da conta decide a área, como na senha.
  if (tipo && conta.tipo !== TIPO[tipo]) {
    if (conta.tipo === "equipe") { await falhou(); throw recusada(); } // "outra área" contaria que é a da equipe
    throw naoPermitido("outra-area", conta.tipo === "gestor" ? "Esta é a sua conta de empresa. Entre pelo aplicativo da empresa." : "Esta conta é de outra área.");
  }
  return abrir(conta, cliente);
}

/** Confirmar com o rosto antes de algo importante, como trocar a chave Pix. */
export async function pedirConfirmacao(conta) {
  const chaves = await ChaveAcesso.findAll({ where: { contaId: conta.id } });
  if (!chaves.length) throw naoPermitido("sem-chave", "Ligue a entrada com rosto ou digital em Configurações.");
  const opcoes = await opcoesUsar(chaves);
  return { desafio: await guardarDesafio("confirmar", opcoes.challenge, conta.id), opcoes };
}
export async function confirmar(conta, { desafio, resposta }) {
  const pergunta = await gastarDesafio(desafio, "confirmar", conta.id);
  const chave = await ChaveAcesso.findOne({ where: { credencial: resposta.id, contaId: conta.id } });
  if (!chave) throw semChave();
  await conferir(chave, resposta, pergunta);
  return { senha: await darPasse(conta.id) };
}
