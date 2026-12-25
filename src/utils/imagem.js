import sharp from "sharp";
import { invalido } from "./app-error.js";

const LADO = 2400;
const ILEGIVEL = () => invalido("arquivo", "Não conseguimos ler este arquivo. Tente outra foto ou um PDF.");

/** Confere pelo conteúdo, não pelo nome. A foto é refeita: some a localização e qualquer coisa escondida nela. */
export async function limparArquivo(conteudo, aceitaPdf) {
  if (conteudo.subarray(0, 5).toString("latin1") === "%PDF-") {
    if (!aceitaPdf) throw invalido("arquivo", "Aqui precisa ser uma foto.");
    return { mime: "application/pdf", conteudo };
  }
  try {
    const foto = sharp(conteudo, { limitInputPixels: 50_000_000 });
    const { format } = await foto.metadata();
    if (!["jpeg", "png", "webp"].includes(format)) throw new Error(format);
    return { mime: "image/jpeg", conteudo: await foto.rotate().resize(LADO, LADO, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 88 }).toBuffer() };
  } catch { throw ILEGIVEL(); }
}
