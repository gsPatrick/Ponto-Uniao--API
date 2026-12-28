/** O lado da empresa na recarga: "Já paguei", o comprovante e desistir. Nada disso muda o saldo. */
import { Arquivo, Cobranca, Empresa, sequelize } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { abrir, prepararEnvio } from "../arquivos/arquivos.service.js";
import { destinoNaTela, recargaTela } from "../pagamentos/cobrar.service.js";
import { faseDe, papelDaRecarga } from "./recarga-fase.js";
import { pedeComprovante } from "./recarga-regra.js";

const achar = async (gestor, id, opcoes) => {
  const c = await Cobranca.findOne({ where: { id, empresaId: gestor.empresaId, faturaId: null, ...(gestor.unidadeId && { unidadeId: gestor.unidadeId }) }, ...opcoes });
  if (!c) throw naoExiste("Não encontramos esta recarga.");
  return c;
};
const comTrava = (gestor, id, fn) => sequelize.transaction(async (transaction) => {
  await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  const c = await achar(gestor, id, { lock: true, transaction });
  if (c.situacao === "paga") throw conflito("ja-paga", "Esta recarga já foi confirmada.");
  if (c.situacao === "cancelada") throw conflito("recarga-cancelada", "Esta recarga foi cancelada. Peça outra.");
  return recargaTela(await fn(c, transaction));
});
export const verRecarga = async (gestor, id) => recargaTela((await destinoNaTela([await achar(gestor, id)]))[0]);
/** Também depois de vencer ou de ser recusada: a pessoa pode ter pago tarde, ou achado o comprovante certo. */
export const informarRecarga = (gestor, id, sim) => comTrava(gestor, id, async (c, transaction) => {
  if (!sim) return faseDe(c) === "conferencia" ? c.update({ informadaEm: null, informadaPor: "" }, { transaction }) : c;
  if (c.modo === "automatico") throw naoPermitido("pix-na-hora", "Este Pix é confirmado na hora. Não precisa avisar.");
  if (faseDe(c) === "conferencia") return c;
  if (pedeComprovante(c) && !(await Arquivo.count({ where: { papel: papelDaRecarga(c.id), situacao: "pronto" }, transaction }))) throw naoPermitido("falta-comprovante", "Anexe o comprovante do Pix antes de avisar que pagou.", { campo: "comprovante" });
  return c.update({ situacao: "aberta", motivo: "", informadaEm: agora(), informadaPor: gestor.nome }, { transaction });
});
export const cancelarRecarga = (gestor, id) => sequelize.transaction(async (transaction) => {
  await Empresa.findByPk(gestor.empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  const c = await achar(gestor, id, { lock: true, transaction });
  if (c.situacao === "paga") throw conflito("ja-paga", "Esta recarga já foi confirmada.");
  if (faseDe(c) === "conferencia") throw conflito("em-conferencia", "Você disse que já pagou esta recarga. Espere a conferência.");
  return recargaTela(c.situacao === "cancelada" ? c : await c.update({ situacao: "cancelada" }, { transaction }));
});
/** Responde para onde mandar o arquivo, como as outras fotos. Um comprovante novo troca o anterior. */
export async function mandarComprovante(gestor, id) {
  const c = await achar(gestor, id);
  if (!["aguardando", "vencida", "recusada", "conferencia"].includes(faseDe(c))) throw conflito("recarga-encerrada", "Esta recarga já foi encerrada.");
  return prepararEnvio(gestor.contaId, papelDaRecarga(c.id));
}
export async function abrirMeuComprovante(gestor, id) {
  await achar(gestor, id);
  const a = await Arquivo.findOne({ where: { papel: papelDaRecarga(id), situacao: "pronto" }, order: [["atualizadoEm", "DESC"]] });
  if (!a) throw naoExiste("Esta recarga não tem comprovante.");
  // Outro gestor da mesma empresa também vê: a permissão de dinheiro já foi conferida.
  return abrir({ id: a.contaId, tipo: "gestor" }, a.id);
}
