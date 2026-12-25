import { Op } from "sequelize";
import { Desafio } from "../../models/index.js";
import { venceu } from "../../utils/app-error.js";
import { resumo, segredo } from "../../utils/cripto.js";
import { agora, daqui } from "../../utils/relogio.js";

const MINUTOS = 10, PASSE_MINUTOS = 5;
export const PASSE = "passe:";

export async function guardarDesafio(uso, desafio, contaId = null) {
  await Desafio.destroy({ where: { venceEm: { [Op.lt]: agora() } } });
  return (await Desafio.create({ uso, desafio, contaId, venceEm: daqui({ minutos: MINUTOS }) })).id;
}
/** Apagar já é gastar: de dois pedidos iguais ao mesmo tempo, só um passa. */
export async function gastarDesafio(id, uso, contaId = null) {
  const d = await Desafio.findOne({ where: { id, uso, contaId, venceEm: { [Op.gt]: agora() } } });
  if (!d || !(await Desafio.destroy({ where: { id } }))) throw venceu("desafio-venceu", "O tempo acabou. Tente de novo.");
  return d.desafio;
}

/** Depois do rosto ou da digital, um passe curto que vale no lugar da senha, uma vez. */
export async function darPasse(contaId) {
  const passe = PASSE + segredo();
  await Desafio.create({ uso: "passe", desafio: resumo(passe), contaId, venceEm: daqui({ minutos: PASSE_MINUTOS }) });
  return passe;
}
export const gastarPasse = async (contaId, passe) => !!(await Desafio.destroy({ where: { contaId, uso: "passe", desafio: resumo(passe), venceEm: { [Op.gt]: agora() } } }));
