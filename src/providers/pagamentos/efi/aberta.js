/**
 * A Efí com a credencial do registro. Abre na primeira chamada e guarda a conexão, com o token dentro.
 * O registro guarda a credencial com que nasceu. Se ela foi trocada por outra da MESMA conta, a de agora serve. De outra conta, nunca.
 */
import { Op } from "sequelize";
import { CredencialGateway } from "../../../models/index.js";
import { env } from "../../../config/env.js";
import { conflito, naoExiste, naoPermitido } from "../../../utils/app-error.js";
import { decifrarTexto } from "../../../utils/cripto.js";
import { criarEfi } from "./index.js";

let opcoes, abertas = new Map();
/** Só nos testes: aponta para a Efí falsa. */
export function usarEfiFalsa(novas) { if (!env.teste) throw new Error("só nos testes"); for (const e of abertas.values()) e.fechar(); abertas = new Map(); opcoes = novas; }
/** A Efí falsa que está em uso, para o teste de conexão feito pela rota também cair nela. Fora dos testes, nada. */
export const opcoesDeTeste = () => opcoes;

/** Só para falar com o gateway. O que sai daqui nunca vai para resposta, log nem auditoria. */
export async function abrirCredencial(id, { transaction, lock } = {}) {
  const c = await CredencialGateway.scope("comValores").findByPk(id, { transaction, lock });
  if (!c) throw naoExiste("Não encontramos esta credencial.");
  if (!c.valoresCifrados) throw conflito("desligada", "Esta credencial foi desligada. Grave outra.");
  return { ambiente: c.ambiente, ...JSON.parse(decifrarTexto(c.valoresCifrados)) };
}
/** A que vale agora, para o que nasce automático. `ouUltimo`: o Pix da pessoa abre mesmo sem credencial ativa, e espera na fila até haver uma. */
export async function gatewayAtual(transaction, { ouUltimo = false } = {}) {
  const c = await CredencialGateway.findOne({ where: { situacao: "ativa" }, transaction }) ?? (ouUltimo ? await CredencialGateway.findOne({ where: { ativadaEm: { [Op.ne]: null } }, order: [["ativadaEm", "DESC"]], transaction }) : null);
  if (!c) throw naoPermitido("sem-gateway", "Não dá para fazer isto agora. Tente de novo mais tarde.");
  return { modo: "automatico", provedor: c.provedor, credencialId: c.id };
}
async function daMesmaConta(id) {
  const [dela, ativa] = await Promise.all([CredencialGateway.findByPk(id), CredencialGateway.findOne({ where: { situacao: "ativa" } })]);
  if (ativa && dela && ativa.contaIndice === dela.contaIndice) return ativa.id;
  // Outra conta: só a própria credencial conhece este registro.
  return id;
}
async function abrir(credencialId) {
  if (!credencialId) throw new Error("registro da Efí sem credencial");
  const id = await daMesmaConta(credencialId), c = await CredencialGateway.findByPk(id, { attributes: ["situacao"] });
  if (!c || c.situacao === "desligada") { abertas.get(id)?.fechar(); abertas.delete(id); throw naoPermitido("sem-gateway", "Não dá para fazer isto agora. Tente de novo mais tarde."); }
  if (!abertas.has(id)) abertas.set(id, criarEfi(await abrirCredencial(id), opcoes));
  return abertas.get(id);
}
const pedir = (operacao, credencialId) => async (...args) => (await abrir(credencialId))[operacao](...args);
/** O provedor da Efí para um registro. As operações são as de todos os provedores. */
export const efiDe = (registro) => ({
  nome: "efi", esperaEquipe: false,
  ...Object.fromEntries(["criarCobranca", "consultarCobranca", "enviarPix", "consultarPix", "saldoNaConta", "saldoComBloqueio", "testarConexao", "cadastrarAviso"].map((o) => [o, pedir(o, registro?.credencialId)])),
  lerAviso() { throw naoExiste("Este endereço não existe na API."); }, // o aviso dela entra por endereço próprio, com a credencial nele
});
