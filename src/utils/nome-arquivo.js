/** O nome que veio do aparelho da pessoa. Serve só para mostrar e baixar: nunca vira caminho nem chave. */
const EXTENSAO = { "image/jpeg": "jpg", "application/pdf": "pdf" };
const CONHECIDA = /\.(jpe?g|png|webp|gif|heic|heif|bmp|tiff?|pdf)$/i;
const NOME_MAX = 100;

/** Tira pasta, letra invisível, letra que inverte a leitura (foto‮gpj.exe) e o que o Windows não aceita. */
export function limparNome(nome) {
  const limpo = nome.split(/[\\/]/).at(-1).normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}<>:"|?*]/gu, "").replace(/\s+/g, " ").replace(/^[.\s]+/, "").trim();
  return [...limpo].slice(0, NOME_MAX).join("") || "arquivo";
}
/** A foto é refeita em JPG: o nome acompanha o que o arquivo é de verdade, e não o que dizia ser. */
export function nomeCerto(nome, mime) {
  const ext = EXTENSAO[mime];
  if (!ext) return nome;
  return nome.toLowerCase().endsWith(`.${ext}`) ? nome : `${nome.replace(CONHECIDA, "") || "arquivo"}.${ext}`;
}
/** Nome com acento vai nas duas formas: a simples para navegador antigo e a completa (RFC 6266). */
export function disposicao(tipo, nome) {
  const simples = nome.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\%;]/g, "_") || "arquivo";
  const completo = encodeURIComponent(nome.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${tipo}; filename="${simples}"; filename*=UTF-8''${completo}`;
}
