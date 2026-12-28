import sharp from "sharp";
import { invalido } from "./app-error.js";
import { umaFoto } from "./pesado.js";

// Servidor pequeno: uma foto usa um núcleo, e nada fica guardado na memória depois.
sharp.concurrency(1);
sharp.cache(false);

const LADO = 2400, MINI = 320;
const ILEGIVEL = () => invalido("arquivo", "Não conseguimos ler este arquivo. Tente outra foto ou um PDF.");

const ehHeic = (c) => c.subarray(4, 8).toString("latin1") === "ftyp" && /^(hei|hev|mif1|msf1)/.test(c.subarray(8, 12).toString("latin1"));

/** Confere pelo conteúdo, não pelo nome. A foto é refeita: some a localização e qualquer coisa escondida nela. */
export async function limparArquivo(conteudo, aceitaPdf) {
  if (conteudo.subarray(0, 5).toString("latin1") === "%PDF-") {
    if (!aceitaPdf) throw invalido("arquivo", "Aqui precisa ser uma foto.");
    return { mime: "application/pdf", conteudo };
  }
  if (ehHeic(conteudo)) throw invalido("arquivo", "Esta foto está em HEIC, o formato do iPhone. Envie em JPG, ou tire um print da foto e envie o print.");
  try { return await umaFoto(async () => {
    const foto = sharp(conteudo, { limitInputPixels: 50_000_000 });
    const { format } = await foto.metadata();
    if (!["jpeg", "png", "webp"].includes(format)) throw new Error(format);
    return { mime: "image/jpeg", conteudo: await foto.rotate().resize(LADO, LADO, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 88 }).toBuffer() };
  }); } catch { throw ILEGIVEL(); }
}
/** A foto pequena da conversa, para não gastar a internet da pessoa. */
export const miniatura = (conteudo) => umaFoto(() => sharp(conteudo).resize(MINI, MINI, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer());
