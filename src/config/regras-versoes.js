/**
 * As versões das regras que esta cópia da API já leu. Versão publicada nunca muda, então guardar é seguro.
 * Quem enche: a leitura de cada pedido, `regrasAgora` e o gancho dos models (todo registro lido traz a versão dele).
 */
import { FUNCOES_PADRAO } from "./funcoes.js";
import { RECEBER_PADRAO, REGRAS_PADRAO } from "./regras.js";

/** As regras que uma função pode ter diferentes da geral. A exceção mora no item da função, em `regras`; chave ausente usa a geral. As outras são da pessoa ou da empresa, e não de uma função. */
export const POR_FUNCAO = Object.freeze([
  "VALOR_HORA_TIPO", "VALOR_HORA_PISO", "VALOR_HORA_TETO", "TAXA_MISSAO_PCT", "HORAS_MIN", "HORAS_MAX", "VAGAS_MAX", "MESES_A_FRENTE", "ADICIONAIS", "NOTAS_MINIMAS",
  "RESERVA_DIAS", "SEGUIDAS_MAX", "CONFIRMA_DE_H", "CONFIRMA_ATE_H", "CANCELA_ATE_H", "SUSPENSAO_DIAS", "SUSPENSAO_SEM_CONFIRMAR_H", "FALTA_DESFAZER_H",
  "ENTRADA_ANTES_MIN", "SAIDA_ATE_MIN", "TOLERANCIA_MIN", "EXTRA_MAX_H",
]);
const lidas = new Map(), resolvidas = new WeakMap();
/** Regra criada depois daquela versão entra com o valor inicial. */
export const completar = (valores) => ({ ...REGRAS_PADRAO, FUNCOES: FUNCOES_PADRAO, RECEBER: RECEBER_PADRAO, ...valores });
const congelar = (v) => { if (v && typeof v === "object") Object.values(v).forEach(congelar); return Object.freeze(v); };
export const guardar = (versao, valores) => { if (!lidas.has(versao)) lidas.set(versao, congelar(structuredClone(completar(valores)))); };
export const temVersao = (versao) => lidas.has(versao);
/**
 * Os valores daquela versão, sem ir ao banco. Com `funcaoId`, já com as exceções da função: use sempre que houver uma missão. Todo registro que já existe usa esta, com o `regraVersao` dele.
 * Versão que veio de SQL solto, e não de um model: chame antes `await carregarRegras([versoes])`.
 */
export function regrasDe(versao, funcaoId) {
  const valores = lidas.get(versao);
  if (!valores) throw new Error(`Regras da versão ${versao} não foram lidas. O registro veio sem regraVersao, ou faltou carregarRegras().`);
  if (arguments.length > 1 && !funcaoId) throw new Error("regrasDe recebeu uma missão sem função: a exceção dela seria esquecida. Traga `funcao` na consulta.");
  return funcaoId ? daFuncao(valores, funcaoId) : valores;
}
const excecoes = (valores, funcaoId) => Object.fromEntries(Object.entries(valores.FUNCOES?.find((f) => f.id === funcaoId)?.regras ?? {}).filter(([regra, v]) => POR_FUNCAO.includes(regra) && v !== null && v !== undefined));
/** As regras gerais com as da função por cima. O único caminho para ler uma regra de POR_FUNCAO quando existe uma missão. */
export function daFuncao(valores, funcaoId) {
  if (!resolvidas.has(valores)) resolvidas.set(valores, new Map());
  const feitas = resolvidas.get(valores);
  if (!feitas.has(funcaoId)) feitas.set(funcaoId, Object.freeze({ ...valores, ...excecoes(valores, funcaoId) }));
  return feitas.get(funcaoId);
}
/** De onde vem cada valor, para o painel: { HORAS_MAX: { valor, de: "funcao", geral } }. */
export function origemDaFuncao(valores, funcaoId) {
  const dela = excecoes(valores, funcaoId);
  return Object.fromEntries(POR_FUNCAO.map((r) => [r, { valor: r in dela ? dela[r] : valores[r], de: r in dela ? "funcao" : "geral", geral: valores[r] }]));
}
/** Só para os testes, que limpam o banco no meio. */
export function esquecerVersoes() { lidas.clear(); guardar(1, {}); }
guardar(1, {});
