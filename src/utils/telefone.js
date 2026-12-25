import { digitos } from "./documentos.js";

/** Dez ou onze números, com DDD, como as telas de perfil aceitam. */
export const ehFixoOuCelular = (v) => [10, 11].includes(digitos(v).length);
/** 11900000000 → (11) 90000-0000 */
export const verTelefone = (v) => (ehFixoOuCelular(v || "") ? digitos(v).replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3") : v || "");
