/** Dia e hora no fuso da unidade. O banco guarda o instante; a tela lê "AAAA-MM-DD" e hora decimal. */
const formatos = new Map();
function partes(instante, fuso) {
  if (!formatos.has(fuso)) formatos.set(fuso, new Intl.DateTimeFormat("sv-SE", { timeZone: fuso, dateStyle: "short", timeStyle: "medium" }));
  return formatos.get(fuso).format(instante); // "2026-12-24 14:40:00"
}
export const FUSO = "America/Sao_Paulo";
export const diaEm = (instante, fuso = FUSO) => partes(instante, fuso).slice(0, 10);
export const momentoEm = (instante, fuso = FUSO) => partes(instante, fuso).slice(0, 16).replace(" ", "T");
/** "2026-12-24T14:40:00-03:00" */
export const momentoCompleto = (instante, fuso = FUSO) => {
  const local = partes(instante, fuso).replace(" ", "T");
  const min = Math.round((Date.parse(`${local}Z`) - Math.floor(instante / 1000) * 1000) / 6e4), abs = Math.abs(min);
  return `${local}${min < 0 ? "-" : "+"}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
};
/** O instante de um dia + minutos desde a meia-noite, naquele fuso. Minutos podem passar de 1440. */
export function instante(dia, minutos, fuso = FUSO) {
  const alvo = Date.parse(`${dia}T00:00:00Z`) + minutos * 6e4;
  const diferenca = (t) => Date.parse(`${partes(new Date(t), fuso).replace(" ", "T")}Z`) - t;
  const palpite = alvo - diferenca(alvo);
  return new Date(alvo - diferenca(palpite));
}
/** Hora decimal desde a meia-noite do dia da missão: 26 é 2h do dia seguinte. */
export const horaDecimal = (quando, dia, fuso = FUSO) => Math.round(((quando - instante(dia, 0, fuso)) / 36e5) * 3600) / 3600;
export const somarDias = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const diaDaSemana = (dia) => new Date(`${dia}T00:00:00Z`).getUTCDay();
export const mesDe = (dia) => dia.slice(0, 7);

const nome = (dia, opcoes) => new Date(`${dia}T00:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", ...opcoes });
/** "Hoje", "Amanhã" ou "Sex, 26/12", como o front escreve. */
export function diaCurto(dia, hoje) {
  if (dia === hoje) return "Hoje";
  if (dia === somarDias(hoje, 1)) return "Amanhã";
  const semana = nome(dia, { weekday: "short" }).replace(".", "");
  return `${semana[0].toUpperCase()}${semana.slice(1)}, ${nome(dia, { day: "2-digit", month: "2-digit" })}`;
}
export const horaTexto = (min) => `${Math.floor(min / 60) % 24}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`;
/** 545 → "09:05" */
export const relogioDe = (min) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
export const minutosDe = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
/** Minutos entre dois horários, inclusive virando a meia-noite. */
export const entre = (de, ate) => (minutosDe(ate) - minutosDe(de) + 1440) % 1440;
