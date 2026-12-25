/** As rotas de conteúdo da equipe. `regras` e `funcoes` entram por aqui também, e publicam uma versão das regras. */
import { regrasDe } from "../../config/regras-versoes.js";
import { REGRAS_PADRAO } from "../../config/regras.js";
import { invalido, naoPermitido } from "../../utils/app-error.js";
import { POR_CHAVE } from "../equipe-apoio/equipe-apoio.constants.js";
import { previaDeRegras, publicarRegras, verVersao } from "../regras/regras.service.js";
import { previaDeConteudo, publicarConteudo, voltarConteudo } from "./conteudos-publicar.service.js";
import { trocaExata } from "./conteudos-ler.service.js";
import { deRegra, verConteudo, verRegra } from "./conteudos-ver.service.js";

export { camposDoConteudo, historicoDeConteudos, listarConteudos } from "./conteudos-ver.service.js";
const paraRegras = (chave, valor) => {
  const lido = POR_CHAVE[chave].safeParse(valor);
  if (!lido.success) throw invalido("dado-invalido", lido.error.issues[0].message, { campo: lido.error.issues[0].path.join(".") || "valor" });
  return chave === "funcoes" ? { FUNCOES: lido.data } : lido.data;
};
async function trocarRegra(equipe, chave, { base, valor, motivo }, ip) {
  const r = await publicarRegras(equipe, { base, valores: paraRegras(chave, valor), motivo }, ip);
  return { ...(await verRegra(chave)), avisos: [], ...(chave === "regras" && { textosACorrigir: r.textosACorrigir }) };
}
const daVersao = async (chave, versao) => { await verVersao(versao); const v = regrasDe(versao); return chave === "funcoes" ? v.FUNCOES : Object.fromEntries(Object.keys(REGRAS_PADRAO).map((k) => [k, v[k]])); };

export async function ver(chave, versao) {
  if (!versao) return verConteudo(chave);
  if (deRegra(chave)) return { chave, versao, valor: await daVersao(chave, versao) };
  const { valor, inicial, em } = await trocaExata(chave, versao);
  return { chave, versao, valor, inicial, em };
}
export const trocar = async (equipe, chave, corpo, ip) => {
  if (deRegra(chave)) return trocarRegra(equipe, chave, corpo, ip);
  const { avisos, mudancas } = await publicarConteudo(equipe, chave, corpo, ip);
  return { ...(await verConteudo(chave)), mudancas, avisos };
};
export const previa = async (chave, { base, valor }) => (deRegra(chave) ? { chave, ...(await previaDeRegras({ base, valores: paraRegras(chave, valor) })) } : previaDeConteudo(chave, { base, valor }));
export async function voltar(equipe, chave, { versao, ...corpo }, ip) {
  // Função criada depois sumiria das missões dela.
  if (chave === "funcoes" && !versao) throw naoPermitido("funcoes", "Para desfazer, envie a lista de funções de novo. O valor anterior está no histórico.");
  if (deRegra(chave)) return trocarRegra(equipe, chave, { ...corpo, valor: versao ? await daVersao(chave, versao) : REGRAS_PADRAO }, ip);
  const { avisos, mudancas } = await voltarConteudo(equipe, chave, { versao, ...corpo }, ip);
  return { ...(await verConteudo(chave)), mudancas, avisos };
}
