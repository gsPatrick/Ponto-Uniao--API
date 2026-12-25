/** O que os testes de anexo repetem. */
import assert from "node:assert/strict";
import sharp from "sharp";
export const MB = 1024 * 1024;
export const FOTO = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#0a7" } }).withExif({ IFD0: { Make: "Celular" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 32/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "46/1 38/1 0/1" } }).jpeg().toBuffer();
export const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
export const PEDIDO = { tipo: "suporte", assunto: "Pagamento", texto: "O meu Pix não caiu ainda." };
/** Reserva e envia. `raiz` muda para a equipe. Devolve o id. */
export async function anexar(n, conteudo = FOTO, nome = "foto.jpg", raiz = "/v1/suporte") {
  const r = await n.post(`${raiz}/anexos`, { nome }); assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const envio = await n.put(r.corpo.enviarPara, conteudo); assert.equal(envio.status, 200, JSON.stringify(envio.corpo));
  return r.corpo.id;
}
