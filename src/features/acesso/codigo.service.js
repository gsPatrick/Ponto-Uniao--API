import { CODIGO_ESPERA_SEG, CODIGO_MINUTOS, CODIGO_TENTATIVAS, PERMISSAO_MINUTOS } from "../../config/regras.js";
import { contar } from "../../middlewares/limite.js";
import { Codigo, sequelize } from "../../models/index.js";
import { invalido, venceu } from "../../utils/app-error.js";
import { indice, resumo, segredo, seisNumeros } from "../../utils/cripto.js";
import { agora, daqui } from "../../utils/relogio.js";
import { mandarEmail } from "../emails/emails.service.js";

const ERRADO = "Código incorreto. Confira os números e tente de novo.";
const MODELO = { cadastro: "codigo-cadastro", senha: "codigo-senha", duasEtapas: "codigo-entrar", contato: "codigo-contato" };
const HORA = 3600;
const misturar = (contaId, uso, code) => indice(`${contaId}:${uso}:${code}`);

/**
 * `pedido` prende o código ao navegador que começou. Sem isso, alguém refaria o
 * cadastro de outra pessoa com a própria senha e esperaria ela digitar o código.
 */
export async function enviarCodigo(conta, uso, { pedido, novoValor, para = conta.email } = {}) {
  await contar(`codigo:${conta.id}:${uso}`, 1, CODIGO_ESPERA_SEG, "Espere um pouco para pedir outro código.");
  // Por uso: pedir muitos códigos de senha nova não pode impedir a pessoa de entrar.
  await contar(`codigo-hora:${conta.id}:${uso}`, 8, HORA, "Você pediu muitos códigos. Tente de novo mais tarde.");
  const code = seisNumeros();
  await Codigo.upsert({
    contaId: conta.id, uso, codigoHash: misturar(conta.id, uso, code), tentativas: 0, venceEm: daqui({ minutos: CODIGO_MINUTOS }),
    usadoEm: null, novoValor: novoValor ?? null, permissaoHash: null, permissaoVenceEm: null, pedidoHash: pedido ? resumo(pedido) : null,
  }, { conflictFields: ["conta_id", "uso"] });
  await mandarEmail(para, MODELO[uso], { codigo: code, minutos: CODIGO_MINUTOS }, { valeMin: CODIGO_MINUTOS, conta: conta.id });
  return { reenviarEm: CODIGO_ESPERA_SEG };
}

/** Gasta uma tentativa antes de comparar: pedidos ao mesmo tempo não ganham tentativas extras. */
export async function gastarCodigo(contaId, uso, code, pedido) {
  const [linhas] = await sequelize.query(`UPDATE codigos SET tentativas = tentativas + 1
    WHERE conta_id = :contaId AND uso = :uso AND usado_em IS NULL AND vence_em > :agora AND tentativas < :max
    RETURNING id, codigo_hash, pedido_hash, novo_valor`, { replacements: { contaId, uso, agora: agora(), max: CODIGO_TENTATIVAS } });
  const [c] = linhas;
  if (!c) throw venceu("codigo-venceu", "Este código não vale mais. Peça outro.");
  if (c.codigo_hash !== misturar(contaId, uso, code) || (c.pedido_hash && c.pedido_hash !== (pedido ? resumo(pedido) : ""))) throw invalido("codigo-incorreto", ERRADO, { campo: "code" });
  const [n] = await Codigo.update({ usadoEm: agora() }, { where: { id: c.id, usadoEm: null } });
  if (!n) throw invalido("codigo-incorreto", ERRADO, { campo: "code" });
  return { id: c.id, novoValor: c.novo_valor };
}
export const codigoErrado = () => invalido("codigo-incorreto", ERRADO, { campo: "code" });

/** Depois do código certo, um passe curto para criar a senha nova. */
export async function darPermissao(codigoId) {
  const permissao = segredo();
  await Codigo.update({ permissaoHash: resumo(permissao), permissaoVenceEm: daqui({ minutos: PERMISSAO_MINUTOS }) }, { where: { id: codigoId } });
  return permissao;
}
export const pedidoVale = async (contaId, uso, pedido) => !!pedido && !!(await Codigo.count({ where: { contaId, uso, pedidoHash: resumo(pedido) } }));

/**
 * Senha nova: qualquer um pede, para qualquer e-mail. O prazo e as tentativas contam pelo e-mail, tenha conta ou não. Se contassem pelo código,
 * só quem tem conta receberia "não vale mais", e a resposta contaria quem existe.
 */
const JANELA = (email) => `senha-nova:${indice(email)}`;
export const abrirJanela = (email) => sequelize.query(`INSERT INTO limites (chave, quantos, ate) VALUES (:chave, 0, :ate)
  ON CONFLICT (chave) DO UPDATE SET quantos = 0, ate = EXCLUDED.ate WHERE limites.ate <= :pode`, { replacements: { chave: JANELA(email), ate: daqui({ minutos: CODIGO_MINUTOS }), pode: daqui({ segundos: CODIGO_MINUTOS * 60 - CODIGO_ESPERA_SEG }) } });
export async function gastarJanela(email) {
  const [linhas] = await sequelize.query("UPDATE limites SET quantos = quantos + 1 WHERE chave = :chave AND ate > :agora AND quantos < :max RETURNING quantos", { replacements: { chave: JANELA(email), agora: agora(), max: CODIGO_TENTATIVAS } });
  if (!linhas.length) throw venceu("codigo-venceu", "Este código não vale mais. Peça outro.");
}
