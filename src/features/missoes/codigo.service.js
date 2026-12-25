/** O código de seis números que a loja mostra. Aqui se conta a tentativa, fora da transação: errar não pode ser desfeito. */
import { CODIGO_LOJA_TENTATIVAS } from "../../config/regras.js";
import { contar } from "../../middlewares/limite.js";
import { Missao, Participacao, sequelize } from "../../models/index.js";
import { invalido, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { decifrarTexto } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { naMissao } from "../participacao/participacao.service.js";
import { abreEntrada, momento } from "./minha-parte.service.js";
import { CODIGO_LOJA_ESPERA_SEG } from "./missoes.constants.js";

const ERRADO = () => invalido("codigo", "Código incorreto. Confira com a loja.", { campo: "code" });

async function achar(contaId, missaoId) {
  const p = await Participacao.findOne({ where: { contaId, missaoId, ...naMissao }, include: { model: Missao, as: "missao" } });
  if (!p) throw naoExiste("Não encontramos esta missão nas suas reservas.");
  return p;
}
/** Conta antes de comparar: vários palpites ao mesmo tempo não passam do limite. Acertou, zera. */
async function tentar(contaId, m, code) {
  const chave = `codigo-loja:${m.id}:${contaId}`;
  await contar(chave, CODIGO_LOJA_TENTATIVAS, CODIGO_LOJA_ESPERA_SEG, "Muitas tentativas. Espere um pouco ou registre a chegada sem código.");
  if (decifrarTexto(m.codigoCifrado) !== code) throw ERRADO();
  await sequelize.query("DELETE FROM limites WHERE chave = :chave", { replacements: { chave } });
}
/** Com internet, código errado é erro. Da fila, devolve false: quem chama manda para análise, então só há um palpite. */
export async function codigoCerto(contaId, missaoId, code, naFila) {
  const { missao } = await achar(contaId, missaoId);
  if (naFila) return decifrarTexto(missao.codigoCifrado) === code;
  await tentar(contaId, missao, code);
  return true;
}
/** A tela confere antes de fechar a folha; nada muda na missão. */
export async function conferirCodigo({ conta }, id, { code, uso }) {
  const p = await achar(conta.id, id);
  if (p.missao.canceladaEm) throw naoPermitido("cancelada", "A loja cancelou esta missão. Não conta como falta.");
  if (p.situacao !== { entrada: "confirmada", saida: "presente" }[uso]) throw naoPermitido("situacao", uso === "entrada" ? "Agora não dá para fazer o check-in." : "Faça o check-in antes do check-out.");
  if (uso === "entrada" && agora() < abreEntrada(p.missao)) throw naoPermitido("cedo", `O check-in abre ${momento(p.missao, abreEntrada(p.missao))}.`);
  await tentar(conta.id, p.missao, code);
  return { ok: true };
}
