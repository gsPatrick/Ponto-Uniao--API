/** Mesmas contas de `lib/validate.js` do front. Mudou lá, muda aqui. */
export const digitos = (v) => String(v).replace(/\D/g, "");

export function ehCpf(v) {
  const n = digitos(v);
  if (n.length !== 11 || /^(\d)\1+$/.test(n)) return false;
  const conta = (t) => (([...n.slice(0, t)].reduce((s, d, i) => s + d * (t + 1 - i), 0) * 10) % 11) % 10;
  return conta(9) === Number(n[9]) && conta(10) === Number(n[10]);
}
export const limparCnpj = (v) => String(v).toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Desde julho de 2026 os 12 primeiros podem ter letras. */
export function ehCnpj(v) {
  const n = limparCnpj(v);
  if (!/^[A-Z0-9]{12}\d{2}$/.test(n) || /^(.)\1+$/.test(n)) return false;
  const conta = (t) => {
    const s = [...n.slice(0, t)].reduce((a, c, i) => a + (c.charCodeAt(0) - 48) * (((t - 1 - i) % 8) + 2), 0);
    return s % 11 < 2 ? 0 : 11 - (s % 11);
  };
  return conta(12) === Number(n[12]) && conta(13) === Number(n[13]);
}
export const verCpf = (n) => n.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
export const esconderCpf = (n) => verCpf(n).replace(/^\d{3}/, "•••").replace(/\d{2}$/, "••");
export const verCnpj = (n) => n.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
export const esconderEmail = (v) => v.replace(/^(.{1,2})[^@]*(@.*)$/, "$1•••$2");

export const ehCelular = (v) => /^[1-9]{2}9\d{8}$/.test(digitos(v));
export const ehTelefone = (v) => /^[1-9]{2}\d{8,9}$/.test(digitos(v));
export const ehNomeCompleto = (v) => v.trim().split(/\s+/).filter((p) => p.length > 1).length >= 2;
export const ehChaveAleatoria = (v) => /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v.trim());
export const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

/** Idade a partir de dd/mm/aaaa, no dia de `hoje`; NaN se a data não existe. */
export function idade(v, hoje) {
  const [d, m, a] = v.split("/").map(Number);
  const data = new Date(a, m - 1, d);
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(v) || a < 1900 || data.getDate() !== d || data.getMonth() !== m - 1) return NaN;
  const antes = hoje.getMonth() < m - 1 || (hoje.getMonth() === m - 1 && hoje.getDate() < d);
  return hoje.getFullYear() - a - (antes ? 1 : 0);
}
