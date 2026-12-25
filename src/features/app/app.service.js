import { NotaApp } from "../../models/index.js";

/** Uma nota por conta: avaliar de novo troca a anterior. */
export async function avaliar({ id }, { nota, notaTexto }) {
  await NotaApp.upsert({ contaId: id, nota, texto: notaTexto });
  return { nota, notaTexto };
}
