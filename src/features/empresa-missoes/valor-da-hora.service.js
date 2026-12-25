/** Quem decide o valor da hora: a tabela da função ou a empresa. `regras` já vêm com as exceções da função (`daFuncao`). Tudo antes do adicional. */
import { reais } from "../../utils/horas.js";
import { emReais } from "../../utils/moeda.js";
import { funcaoNaRegra, regrasDe } from "../regras/regras.service.js";

/** { tipo, tabela, piso, teto } em centavos; piso e teto são null quando não há. */
export function faixaDoValor(funcao, regras) {
  const { VALOR_HORA_TIPO: tipo, VALOR_HORA_PISO: piso, VALOR_HORA_TETO: teto } = regras, centavos = (v) => (v ? Math.round(v * 100) : null);
  if (tipo === "fixo") return { tipo, tabela: funcao.centavos, piso: null, teto: null };
  return { tipo, tabela: funcao.centavos, piso: tipo === "minimo" ? funcao.centavos : centavos(piso), teto: centavos(teto) };
}
/** `pedido` em centavos, ou null para usar o da tabela. Com erro, `centavos` é o mais perto que a regra aceita: é ele que a tela mostra para confirmar. `recusa` diz se quem mandou precisa corrigir: no fixo, o que a tela manda é ignorado, e vale a tabela. */
export function valorDaHora(funcao, regras, pedido) {
  const f = faixaDoValor(funcao, regras);
  if (pedido === null || pedido === undefined || pedido === f.tabela) return { ...f, centavos: f.tabela, erro: "", recusa: false };
  if (f.tipo === "fixo") return { ...f, centavos: f.tabela, erro: `O valor desta função é fixo: ${emReais(f.tabela)} por hora.`, recusa: false };
  if (f.piso !== null && pedido < f.piso) return { ...f, centavos: f.piso, erro: `O valor mínimo desta função é ${emReais(f.piso)} por hora.`, recusa: true };
  if (f.teto !== null && pedido > f.teto) return { ...f, centavos: f.teto, erro: `O valor máximo desta função é ${emReais(f.teto)} por hora.`, recusa: true };
  return { ...f, centavos: pedido, erro: "", recusa: false };
}
/** Para a tela: { rate, kind, table, min, max }, em reais. */
export const faixaNaTela = (f) => ({ rate: reais(f.centavos ?? f.tabela), kind: f.tipo, table: reais(f.tabela), min: f.piso === null ? null : reais(f.piso), max: f.teto === null ? null : reais(f.teto) });

/** O valor da hora sem o adicional. Missão de antes desta coluna sempre usou a tabela da versão dela. */
export const baseDaMissao = (m) => m.valorBaseCentavos ?? (m.adicional ? funcaoNaRegra(regrasDe(m.regraVersao), m.funcao)?.centavos : null) ?? m.valorHoraCentavos;

/**
 * Repetir ou usar um modelo é uma missão nova: vale a regra de agora. `antes`: o valor daquela vez; `escolhido`: se a empresa tinha saído da tabela.
 * null se a função não recebe mais missões.
 */
export function valorDeNovo(valores, regras, funcaoId, { antes, escolhido }) {
  const funcao = funcaoNaRegra(valores, funcaoId);
  if (!funcao || funcao.ativa === false) return null;
  const f = valorDaHora(funcao, regras, escolhido ? antes : null), mudou = f.centavos !== antes;
  return { ...faixaNaTela(f), was: reais(antes), changed: mudou, note: mudou ? `O valor da hora mudou de ${emReais(antes)} para ${emReais(f.centavos)}.` : "" };
}
