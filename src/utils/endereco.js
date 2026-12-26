export const PARTES = ["rua", "numero", "complemento", "bairro", "cidade", "uf"];
export const partesDe = (d) => Object.fromEntries(PARTES.map((k) => [k, d[k] ?? ""]));
/** "Praça da Sé, 1, Casa 2, Sé, São Paulo, SP": a linha que as telas mostram. */
export const linhaDe = (d) => PARTES.map((k) => d[k]).filter(Boolean).join(", ");
