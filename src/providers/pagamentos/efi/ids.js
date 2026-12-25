/**
 * O nosso id em cada registro é `cob-<uuid>`, `pix-<uuid>-1`, `cred-<uuid>-1` ou `com-<uuid>-1` (a comissão). A Efí só aceita letras e números, até 35.
 * Vai e volta sem tabela: o mesmo registro dá sempre o mesmo id, e é isso que impede pagar duas vezes.
 */
const UUID = "([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})";
const comTracos = (h) => h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
const ENVIO = { pix: "p", cred: "c", com: "m" }, DE_VOLTA = { p: "pix", c: "cred", m: "com" };

export function txidDe(id) {
  const m = id.match(new RegExp(`^cob-${UUID}$`));
  if (!m) throw new Error("id de cobrança fora do formato");
  return m.slice(1).join("");
}
/** Uma letra, 32 do uuid e até duas da tentativa, em base 36. */
export function idEnvioDe(id) {
  const m = id.match(new RegExp(`^(pix|cred|com)-${UUID}-([1-9]\\d{0,3})$`)), vez = m && Number(m[7]).toString(36);
  if (!m || vez.length > 2) throw new Error("id de Pix fora do formato");
  return `${ENVIO[m[1]]}${m.slice(2, 7).join("")}${vez}`;
}
/** De volta ao nosso. O que não nasceu aqui (alguém mandou um Pix pelo aplicativo da Efí) dá null. */
export const cobrancaDe = (txid) => (/^[0-9a-f]{32}$/.test(txid ?? "") ? `cob-${comTracos(txid)}` : null);
export function pixDe(idEnvio) {
  const m = String(idEnvio ?? "").match(/^([pcm])([0-9a-f]{32})([1-9a-z][0-9a-z]?)$/);
  return m && `${DE_VOLTA[m[1]]}-${comTracos(m[2])}-${parseInt(m[3], 36)}`;
}
