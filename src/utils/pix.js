/** Chave Pix: descobrir o tipo, conferir e esconder. */
import { digitos, ehCelular, ehChaveAleatoria, ehCpf } from "./documentos.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** O front manda só o texto. Onze números podem ser CPF ou celular: vale o CPF da própria pessoa; depois, o celular. */
export function tipoDaChave(chave, cpf) {
  if (chave.includes("@")) return "email";
  if (ehChaveAleatoria(chave)) return "aleatoria";
  return digitos(chave) === cpf || !ehCelular(chave) ? "cpf" : "celular";
}
export const limparChave = (tipo, chave) => (["cpf", "celular"].includes(tipo) ? digitos(chave) : chave.trim().toLowerCase());
const CONFERE = { cpf: ehCpf, celular: ehCelular, email: (v) => EMAIL.test(v), aleatoria: ehChaveAleatoria };
export const ehChave = (tipo, chave) => CONFERE[tipo](chave);
/** Igual ao `mask` das telas de Ganhos. */
export const esconderChave = (v) => (!v ? "" : v.includes("@") ? v.replace(/^(.{2}).*(@.*)$/, "$1•••$2") : `•••${v.slice(-4)}`);
