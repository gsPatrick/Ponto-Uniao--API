import { Op } from "sequelize";
import { SESSAO_DIAS } from "../../config/regras.js";
import { contar, devolverTentativa } from "../../middlewares/limite.js";
import { Auditoria, ChaveAcesso, Conta, Sessao } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { conferirSenha } from "../../utils/cripto.js";
import { digitos } from "../../utils/documentos.js";
import { daqui } from "../../utils/relogio.js";
import { enviarCodigo, gastarCodigo } from "../acesso/codigo.service.js";
import { gastarPasse, PASSE } from "../biometria/desafio.service.js";
import { encerrarSessao, encerrarTodas } from "../acesso/sessao.service.js";
import { tentarEmail } from "../emails/emails.service.js";

/** Pede a senha de novo antes de mexer no que um ladrão de conta mexeria. O passe do rosto ou da digital vale igual. */
export async function exigirSenha(conta, senha) {
  const chave = `senha:${conta.id}`;
  // Conta antes de conferir: muitas tentativas juntas não passam do limite. A certa devolve só a dela; as erradas continuam contando.
  await contar(chave, 8, 900);
  if (senha.startsWith(PASSE) && await gastarPasse(conta.id, senha)) return devolverTentativa(chave);
  if (!(await conferirSenha(conta.senhaHash, senha))) throw naoPermitido("senha-incorreta", "Senha incorreta.", { campo: "senha" });
  await devolverTentativa(chave);
}
const abertas = (contaId) => ({ contaId, encerradaEm: null, ultimoAcesso: { [Op.gt]: daqui({ dias: -SESSAO_DIAS }) } });
/** O que a tela só lê: há chave de acesso? Há outro aparelho com a conta aberta? Muda pelas rotas próprias, nunca em /preferencias. */
export async function acessosDe(conta, atual) {
  const [chaves, outros] = await Promise.all([ChaveAcesso.count({ where: { contaId: conta.id } }), Sessao.count({ where: { ...abertas(conta.id), id: { [Op.ne]: atual.id } } })]);
  return { biometria: chaves > 0, outroAparelho: outros > 0 };
}
export async function listarSessoes(conta, atual) {
  const lista = await Sessao.findAll({ where: abertas(conta.id), order: [["ultimoAcesso", "DESC"]] });
  return lista.map((s) => ({ id: s.id, aparelho: s.aparelho, navegador: s.navegador, sistema: s.sistema, desde: s.criadoEm, ultimoAcesso: s.ultimoAcesso, atual: s.id === atual.id }));
}
export async function desligarSessao(conta, id) {
  const s = await Sessao.findOne({ where: { id, contaId: conta.id, encerradaEm: null } });
  if (!s) throw naoExiste("Este aparelho já saiu.");
  await encerrarSessao(s);
}
/** Todos os aparelhos, menos este. Devolve quantos saíram. */
export async function desligarOutras(conta, atual) {
  const [quantos] = await encerrarTodas(conta.id, { menos: atual.id });
  return quantos;
}
export async function mudarDuasEtapas(conta, senha, ligar, ip) {
  await exigirSenha(conta, senha);
  if (conta.tipo === "equipe" && !ligar) throw naoPermitido("obrigatorio", "Para a equipe, as duas etapas são obrigatórias.");
  await conta.update({ duasEtapas: ligar });
  await Auditoria.create({ contaId: conta.id, acao: ligar ? "duas-etapas.ligar" : "duas-etapas.desligar", alvo: conta.id, ip });
}
/** E-mail novo recebe o código; o celular é confirmado pelo e-mail atual enquanto não há SMS. */
export async function pedirContato(conta, { email, telefone, senha }) {
  await exigirSenha(conta, senha);
  if (email && email === conta.email) throw naoPermitido("mesmo-contato", "Este já é o seu e-mail.", { campo: "email" });
  if (telefone && digitos(telefone) === conta.celular) throw naoPermitido("mesmo-contato", "Este já é o seu celular.", { campo: "telefone" });
  if (email && await Conta.count({ where: { tipo: conta.tipo, email, excluidaEm: null } })) throw conflito("email-ocupado", "Este e-mail já tem conta.", { campo: "email" });
  return enviarCodigo(conta, "contato", { novoValor: JSON.stringify(email ? { email } : { celular: digitos(telefone) }), para: email || conta.email });
}
export async function confirmarContato(conta, code, ip) {
  const mudanca = JSON.parse((await gastarCodigo(conta.id, "contato", code)).novoValor);
  const antigo = conta.email;
  try { await conta.update(mudanca); } catch (e) {
    if (e.name === "SequelizeUniqueConstraintError") throw conflito("email-ocupado", "Este e-mail já tem conta.", { campo: "email" });
    throw e;
  }
  await Auditoria.create({ contaId: conta.id, acao: "contato.mudar", alvo: conta.id, detalhe: { campo: Object.keys(mudanca)[0] }, ip });
  if (mudanca.email) await tentarEmail(antigo, "email-mudou");
  return { email: conta.email, telefone: conta.celular };
}
