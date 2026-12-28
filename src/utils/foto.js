/** Foto de perfil e logo. O corte é o de lib/photo.js do front: { x, y, z, r }, sem depender de pixels. */
import sharp from "sharp";
import { invalido } from "./app-error.js";
import { limparArquivo } from "./imagem.js";
import { umaFoto } from "./pesado.js";

const BASE = 1080;
export const TAMANHOS = [512, 128, 64];
export const APROXIMA_MAX = 4;

const virada = (r) => Math.abs(r / 90) % 2 === 1;
const lados = ({ w, h }, r) => { const menor = Math.min(w, h); return virada(r) ? [h / menor, w / menor] : [w / menor, h / menor]; };
const entre = (v, max) => Math.min(max, Math.max(-max, v));
/** Segura o corte: a foto sempre cobre o quadro inteiro. */
export function encaixar(foto, corte) {
  const z = Math.min(APROXIMA_MAX, Math.max(1, corte.z));
  const [w, h] = lados(foto, corte.r);
  return { x: entre(corte.x, (w * z - 1) / 2), y: entre(corte.y, (h * z - 1) / 2), z, r: corte.r % 360 };
}
/** Em foto de pé o rosto costuma estar em cima: começa um pouco para lá. */
export const primeiroCorte = (foto) => encaixar(foto, { x: 0, y: (lados(foto, 0)[1] - 1) * 0.18, z: 1, r: 0 });

/** A foto inteira em tamanho leve, sem localização. Serve para ajustar o corte depois. */
export async function prepararBase(conteudo) {
  if (!Buffer.isBuffer(conteudo) || !conteudo.length) throw invalido("arquivo", "Escolha um arquivo de imagem.");
  if (conteudo.subarray(0, 5).toString("latin1") === "%PDF-") throw invalido("arquivo", "Escolha um arquivo de imagem.");
  const limpa = await limparArquivo(conteudo, false).catch(() => { throw invalido("arquivo", "Não deu para abrir esta foto. Tente uma em JPG ou PNG."); });
  const { width, height } = await sharp(limpa.conteudo).metadata();
  const k = Math.min(1, BASE / Math.min(width, height), (BASE * 2) / Math.max(width, height));
  const [w, h] = [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
  return { conteudo: await umaFoto(() => sharp(limpa.conteudo).resize(w, h, { fit: "fill" }).jpeg({ quality: 85 }).toBuffer()), w, h };
}
/** O recorte quadrado em cada tamanho: { 512: Buffer, 128: Buffer, 64: Buffer }. */
export const recortar = (base, corte) => umaFoto(async () => {
  const girada = sharp(await sharp(base.conteudo).rotate(corte.r).toBuffer());
  const [w, h] = virada(corte.r) ? [base.h, base.w] : [base.w, base.h];
  const lado = Math.min(w, h) / corte.z;
  const size = Math.max(1, Math.floor(lado));
  const inicio = (total, desvio) => Math.min(total - size, Math.max(0, Math.round(total / 2 - lado / 2 - desvio * lado)));
  const quadro = girada.extract({ left: inicio(w, corte.x), top: inicio(h, corte.y), width: size, height: size });
  return Object.fromEntries(await Promise.all(TAMANHOS.map(async (t) => [t, await quadro.clone().resize(t, t).webp({ quality: 84 }).toBuffer()])));
});
