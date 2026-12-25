/** Um papel em PDF, A4: marca, título, campos e linhas com valor à direita. Quebra de página e repete o cabeçalho sozinho. */
import PDFDocument from "pdfkit";

const [LARGURA, ALTURA, MARGEM] = [595.28, 841.89, 48];
const UTIL = LARGURA - MARGEM * 2;
const FIM = ALTURA - 76; // daqui para baixo é rodapé
const [AZUL, LARANJA, CINZA, LINHA] = ["#12235A", "#FF6B1A", "#5B668C", "#C9D5F5"];
/** As letras embutidas do PDF só vão até o alfabeto latino: o que passar disso sairia como lixo. */
const limpar = (v) => String(v ?? "").normalize("NFC").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, "").replace(/\s+/g, " ").trim();

function marca(d) {
  d.save().translate(MARGEM, 40).scale(0.5);
  d.path("M14 24v10a18 18 0 0 0 36 0V24").lineWidth(12).lineCap("round").stroke(AZUL);
  d.circle(32, 18, 9).fill(LARANJA).restore();
  d.fillColor(AZUL).font("Helvetica-Bold").fontSize(13).text("ponto união", MARGEM + 36, 50, { lineBreak: false });
}
function rodape(d, aviso) {
  const { start, count } = d.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    d.switchToPage(i);
    d.page.margins.bottom = 0; // sem isto, escrever no rodapé abriria outra página
    d.fillColor(CINZA).font("Helvetica").fontSize(8.5).text(aviso, MARGEM, ALTURA - 48, { width: UTIL - 90, lineBreak: false });
    d.text(`Página ${i + 1} de ${count}`, MARGEM, ALTURA - 48, { width: UTIL, align: "right", lineBreak: false });
  }
}
/** campos: [[nome, valor]]. linhas: [[texto, valor]]. total: a última linha, em destaque. */
export function papelPdf({ titulo, campos, linhas, total, aviso }) {
  const d = new PDFDocument({ size: "A4", margin: MARGEM, bufferPages: true, info: { Title: limpar(titulo), Author: "Ponto União", Creator: "Ponto União" }, lang: "pt-BR" });
  const pedacos = [];
  const pronto = new Promise((ok, falhou) => { d.on("data", (p) => pedacos.push(p)).on("end", () => ok(Buffer.concat(pedacos))).on("error", falhou); });

  marca(d);
  d.fillColor(AZUL).font("Helvetica-Bold").fontSize(22).text(limpar(titulo), MARGEM, 92, { width: UTIL });
  let y = d.y + 18;
  const meia = (UTIL - 24) / 2;
  for (let i = 0; i < campos.length; i += 2) {
    const alturas = campos.slice(i, i + 2).map(([nome, valor], j) => {
      const x = MARGEM + j * (meia + 24);
      d.fillColor(CINZA).font("Helvetica").fontSize(9).text(limpar(nome), x, y, { width: meia });
      d.fillColor(AZUL).font("Helvetica-Bold").fontSize(11.5).text(limpar(valor) || "Não informado", x, y + 13, { width: meia });
      return d.y;
    });
    y = Math.max(...alturas) + 12;
  }
  y += 6;
  const linha = ([texto, valor = ""], forte = false) => {
    d.font(forte ? "Helvetica-Bold" : "Helvetica").fontSize(forte ? 12 : 10);
    const largura = valor ? UTIL - 120 : UTIL;
    const altura = Math.max(14, d.heightOfString(limpar(texto), { width: largura }));
    if (y + altura + 16 > FIM) { d.addPage(); marca(d); y = 92; d.font(forte ? "Helvetica-Bold" : "Helvetica").fontSize(forte ? 12 : 10); }
    d.moveTo(MARGEM, y).lineTo(MARGEM + UTIL, y).lineWidth(0.75).stroke(LINHA);
    d.fillColor(AZUL).text(limpar(texto), MARGEM, y + 8, { width: largura });
    if (valor) d.text(limpar(valor), MARGEM + UTIL - 115, y + 8, { width: 115, align: "right" });
    y += altura + 16;
  };
  linhas.forEach((l) => linha(l));
  if (total) linha(total, true);
  rodape(d, limpar(aviso));
  d.end();
  return pronto;
}
export const enviarPdf = (res, nome, conteudo) => res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}"` }).send(conteudo);
