import { CONVITE_DIAS } from "../../config/regras.js";
import { env } from "../../config/env.js";
import { Unidade } from "../../models/index.js";
import { resumo, segredo } from "../../utils/cripto.js";
import { primeiroNome } from "../../utils/nome.js";
import { agora, daqui } from "../../utils/relogio.js";
import { tentarEmail } from "../emails/emails.service.js";

/** O endereço leva o segredo; o banco guarda só o resumo dele. O prazo da regra de agora fica gravado no convite. */
export function novoConvite(valores = {}) {
  const token = segredo();
  return { token, campos: { conviteHash: resumo(token), conviteVenceEm: daqui({ dias: valores.CONVITE_DIAS ?? CONVITE_DIAS }) } };
}
const PAPEL = { dono: "Responsável", gerente: "Gerente", financeiro: "Financeiro" };
/** E-mail que falha não desfaz o convite: dá para reenviar. */
export async function enviarConvite({ gestor, token, empresa }) {
  const unidade = gestor.unidadeId ? (await Unidade.findByPk(gestor.unidadeId, { attributes: ["nome"] }))?.nome : "";
  const dias = Math.max(1, Math.round((gestor.conviteVenceEm - agora()) / 864e5)); // o prazo é o que ficou gravado no convite, não o de hoje
  const link = `${env.WEB_ORIGENS[0] || ""}/convite?g=${token}`;
  await tentarEmail(gestor.email, "convite-gestor", { area: "empresa", empresa: empresa.nome, nome: primeiroNome(gestor.nome), papel: PAPEL[gestor.papel], unidade: unidade ?? "", dias, link }, { valeMin: dias * 1440 });
}
