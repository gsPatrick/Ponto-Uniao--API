/** O código que o banco dá a cada Pix: E, 8 números do banco, ano, mês, dia, hora e minuto (UTC) e 11 letras ou números. */
const FORMATO = /^E\d{8}(20\d{2})(\d{2})(\d{2})(\d{2})(\d{2})[A-Z0-9]{11}$/;
/** Sem espaços e em maiúsculas: colar de dois jeitos não vira dois códigos. */
export const limparCodigoDoPix = (v) => String(v).replace(/\s/g, "").toUpperCase();
/** Quando o Pix foi feito. null: não é um código, ou a data não existe. */
export function quandoFoiOPix(codigo) {
  const m = FORMATO.exec(codigo); if (!m) return null;
  const [ano, mes, dia, hora, minuto] = m.slice(1).map(Number), d = new Date(Date.UTC(ano, mes - 1, dia, hora, minuto));
  return d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia && hora < 24 && minuto < 60 ? d : null;
}
