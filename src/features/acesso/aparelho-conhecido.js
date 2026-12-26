/**
 * Quem já entrou neste navegador tem a própria conta de tentativas. Sem isso, bastava errar a senha de alguém dez vezes para trancar a pessoa do lado de fora.
 * O cookie não abre nada: só separa a contagem, e vale para um e-mail. Todas as áreas recebem, para ele não contar que a conta é da equipe.
 */
import { timingSafeEqual } from "node:crypto";
import { indice, segredo } from "../../utils/cripto.js";

const assinar = (email, marca) => indice(`aparelho:${email}:${marca}`);
export function marcaNova(email) { const marca = segredo(); return `${marca}.${assinar(email, marca)}`; }
/** A marca, se foi a API que deu para este e-mail. */
export function marcaDe(cookie, email) {
  const [marca, assinatura = ""] = String(cookie ?? "").split("."), certa = Buffer.from(assinar(email, marca)), veio = Buffer.from(assinatura);
  return marca && veio.length === certa.length && timingSafeEqual(veio, certa) ? marca : null;
}
