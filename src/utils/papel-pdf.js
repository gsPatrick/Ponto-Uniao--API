/** Entrega um PDF pronto. O desenho e os modelos ficam em templates/pdf. */
export { montarPdf } from "../templates/pdf/index.js";
/** Traz dado de uma pessoa ou empresa: não fica guardado no caminho. */
export const enviarPdf = (res, nome, conteudo) => res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}"`, "Cache-Control": "private, no-store" }).send(conteudo);
