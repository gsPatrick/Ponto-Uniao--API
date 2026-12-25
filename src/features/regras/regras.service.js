/**
 * As regras do negócio, em versões. Contrato: Maturacao/14-regras-versionadas.md.
 *   ação nova que grava      const { versao, valores } = await regrasAgora(transaction)
 *   registro que já existe   const valores = regrasDe(registro.regraVersao)
 *   varrer muitos em SQL     utils/regra-sql.js
 */
export { regrasDe } from "../../config/regras-versoes.js";
export { carregarRegras } from "../../models/RegraVersao.js";
export { historicoDeRegras, verVersao } from "./regras-historico.service.js";
export { regrasAgora } from "./regras-ler.service.js";
export { publicarRegras, previaDeRegras } from "./regras-publicar.service.js";

/** A função daquela versão: { id, nome, centavos, curso?, conquista?, ativa? }. */
export const funcaoNaRegra = (valores, id) => valores.FUNCOES.find((f) => f.id === id);
