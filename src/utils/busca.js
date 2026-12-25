/** Busca como a do front: sem acento, sem maiúscula, e todas as palavras precisam aparecer. */
export const semAcento = (v) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const palavras = (busca = "") => semAcento(busca).split(/\s+/).filter(Boolean);
export const combina = (texto, busca) => { const t = semAcento(texto); return palavras(busca).every((p) => t.includes(p)); };
/** O mesmo, dentro do banco. `coluna` nunca vem de fora. */
export const semAcentoSql = (coluna) => `regexp_replace(normalize(lower(${coluna}), NFD), '[\\u0300-\\u036f]', '', 'g')`;
/** Para LIKE: % e _ digitados valem como letra. */
export const contem = (palavra) => `%${palavra.replace(/[\\%_]/g, "\\$&")}%`;
