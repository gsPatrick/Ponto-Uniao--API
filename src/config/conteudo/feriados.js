/** Feriados nacionais e o adicional sugerido, iguais a lib/holidays.js do front. Feriado de cidade ou de estado não entra. */
import { ADICIONAIS, regra } from "../regras.js";
import { somarDias } from "../../utils/tempo.js";

const FIXOS = {
  "01-01": "Ano-Novo", "04-21": "Tiradentes", "05-01": "Dia do Trabalho", "09-07": "Independência", "10-12": "Nossa Senhora Aparecida",
  "11-02": "Finados", "11-15": "Proclamação da República", "11-20": "Consciência Negra", "12-25": "Natal",
};
/** Dias contados a partir da Páscoa. `true`: ponto facultativo, não é feriado. */
const MOVEIS = [[-48, "Carnaval", true], [-47, "Carnaval", true], [-2, "Sexta-feira Santa"], [60, "Corpus Christi", true]];

/** Domingo de Páscoa, pelo cálculo gregoriano. */
export function pascoa(ano) {
  const [a, b, c] = [ano % 19, Math.floor(ano / 100), ano % 100];
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return `${ano}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}
/** { name, optional } do dia, ou null. O fixo vale mais que o móvel. */
export function feriadoDe(dia) {
  if (FIXOS[dia.slice(5)]) return { name: FIXOS[dia.slice(5)], optional: false };
  const base = pascoa(Number(dia.slice(0, 4)));
  const achado = MOVEIS.find(([n]) => somarDias(base, n) === dia);
  return achado ? { name: achado[1], optional: !!achado[2] } : null;
}
const doAno = (ano) => [...new Set([...Object.keys(FIXOS).map((d) => `${ano}-${d}`), ...MOVEIS.map(([n]) => somarDias(pascoa(ano), n))])].sort().map((date) => ({ date, ...feriadoDe(date) }));
/** A equipe pode trocar os adicionais oferecidos: vale o maior da lista que não passe da sugestão. Igual a lib/holidays.js. */
const cabe = (n) => Math.max(0, ...ADICIONAIS.filter((a) => a <= n));
export const feriados = (ano) => ({
  dias: [ano, ano + 1].flatMap(doAno),
  madrugada: { from: regra.MADRUGADA_DE_H, to: regra.MADRUGADA_ATE_H },
  adicional: { noite: cabe(regra.ADICIONAL_NOITE_PCT), domingo: cabe(regra.ADICIONAL_DOMINGO_PCT), facultativo: cabe(regra.ADICIONAL_FACULTATIVO_PCT), feriado: cabe(regra.ADICIONAL_FERIADO_PCT) },
});
