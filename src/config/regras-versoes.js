/**
 * As versões das regras que esta cópia da API já leu. Versão publicada nunca muda, então guardar é seguro.
 * Quem enche: a leitura de cada pedido, `regrasAgora` e o gancho dos models (todo registro lido traz a versão dele).
 */
import { FUNCOES_PADRAO } from "./funcoes.js";
import { RECEBER_PADRAO, REGRAS_PADRAO } from "./regras.js";

const lidas = new Map();
/** Regra criada depois daquela versão entra com o valor inicial. */
export const completar = (valores) => ({ ...REGRAS_PADRAO, FUNCOES: FUNCOES_PADRAO, RECEBER: RECEBER_PADRAO, ...valores });
const congelar = (v) => { if (v && typeof v === "object") Object.values(v).forEach(congelar); return Object.freeze(v); };
export const guardar = (versao, valores) => { if (!lidas.has(versao)) lidas.set(versao, congelar(structuredClone(completar(valores)))); };
export const temVersao = (versao) => lidas.has(versao);
/**
 * Os valores daquela versão, sem ir ao banco. Todo registro que já existe usa esta, com o `regraVersao` dele.
 * Versão que veio de SQL solto, e não de um model: chame antes `await carregarRegras([versoes])`.
 */
export function regrasDe(versao) {
  const valores = lidas.get(versao);
  if (!valores) throw new Error(`Regras da versão ${versao} não foram lidas. O registro veio sem regraVersao, ou faltou carregarRegras().`);
  return valores;
}
/** Só para os testes, que limpam o banco no meio. */
export function esquecerVersoes() { lidas.clear(); guardar(1, {}); }
guardar(1, {});
