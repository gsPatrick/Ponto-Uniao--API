/** Horas, lugares, adicional e nota pelas regras de agora, com as da função por cima. Roda dentro da transação: a regra trocada no meio não deixa passar o limite antigo. */
import { conta, horas } from "../../config/regras-texto/escrever.js";
import { invalido } from "../../utils/app-error.js";
import { daFuncao, funcaoNaRegra } from "../regras/regras.service.js";

export function conferirForma(dados, valores) {
  const recusa = (campo, texto) => invalido("dado-invalido", texto, { campo });
  const funcao = funcaoNaRegra(valores, dados.roleId);
  if (!funcao || funcao.ativa === false) throw recusa("roleId", "Esta função não recebe missões novas.");
  const r = daFuncao(valores, dados.roleId);
  if (dados.hours < r.HORAS_MIN || dados.hours > r.HORAS_MAX) throw recusa("hours", r.HORAS_MIN === r.HORAS_MAX ? `A missão tem ${horas(r.HORAS_MAX)}.` : `A missão vai de ${horas(r.HORAS_MIN)} a ${horas(r.HORAS_MAX)}.`);
  if (dados.seats > r.VAGAS_MAX) throw recusa("seats", `Até ${conta(r.VAGAS_MAX, "pessoa", "pessoas")} por missão.`);
  if (!r.ADICIONAIS.includes(dados.bonus)) throw recusa("bonus", "Escolha um adicional da lista.");
  if (!r.NOTAS_MINIMAS.includes(dados.needs?.rating ?? dados.rating ?? 0)) throw recusa(dados.needs ? "needs" : "rating", "Escolha uma nota mínima da lista.");
}
