import { CONVITE_DIAS } from "../../config/regras.js";
import { env } from "../../config/env.js";
import { Unidade } from "../../models/index.js";
import { codigoDoConvite, resumo } from "../../utils/cripto.js";
import { primeiroNome } from "../../utils/nome.js";
import { agora, daqui } from "../../utils/relogio.js";
import { tentarEmail } from "../emails/emails.service.js";

export const enderecoDoConvite = (token) => `${env.WEB_ORIGENS[0] || ""}/convite?g=${token}`;
/**
 * O endereço leva o código; o banco guarda só o resumo dele. O prazo da regra de agora fica gravado no convite.
 * `envio`: o do convite de antes. O novo é o seguinte, e o endereço antigo deixa de valer.
 */
export function novoConvite(id, envio, valores = {}) {
  const conviteEnvio = (envio ?? 0) + 1, token = codigoDoConvite(id, conviteEnvio);
  return { token, campos: { conviteEnvio, conviteHash: resumo(token), conviteVenceEm: daqui({ dias: valores.CONVITE_DIAS ?? CONVITE_DIAS }) } };
}
/** O endereço de um convite que ainda abre, ou null: aceito, vencido, cancelado ou de antes do `conviteEnvio`. */
export function enderecoAberto(g) {
  if (g.aceitoEm || g.removidoEm || !g.conviteEnvio || !(g.conviteVenceEm > agora())) return null;
  const token = codigoDoConvite(g.id, g.conviteEnvio);
  return resumo(token) === g.conviteHash ? enderecoDoConvite(token) : null; // a chave do servidor mudou: este código não abre mais
}
const PAPEL = { dono: "Responsável", gerente: "Gerente", financeiro: "Financeiro" };
/** E-mail que falha não desfaz o convite: dá para reenviar. */
export async function enviarConvite({ gestor, token, empresa }) {
  const unidade = gestor.unidadeId ? (await Unidade.findByPk(gestor.unidadeId, { attributes: ["nome"] }))?.nome : "";
  const dias = Math.max(1, Math.round((gestor.conviteVenceEm - agora()) / 864e5)); // o prazo é o que ficou gravado no convite, não o de hoje
  const link = enderecoDoConvite(token);
  await tentarEmail(gestor.email, "convite-gestor", { area: "empresa", empresa: empresa.nome, nome: primeiroNome(gestor.nome), papel: PAPEL[gestor.papel], unidade: unidade ?? "", dias, link }, { valeMin: dias * 1440 });
}
