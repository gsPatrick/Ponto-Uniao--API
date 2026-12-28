/**
 * O desenho de todo PDF do sistema, em A4. Cada documento desta pasta só diz o que vai nele.
 *
 * titulo; selo: { texto, tom: "certo" | "espera" | "alerta" }; destaque: [nome, valor], o número grande do alto
 * campos: [[nome, valor]]; o vazio some
 * blocos: [{ titulo, valor, texto, vazio, linhas: [{ data, texto, apoio, valor }], paragrafos: [texto | [itens]] }]
 * somas: [[nome, valor]]; total: [nome, valor], em destaque. aviso: frase fixa do documento
 * observacao, rodape, contato e emissor { razao, cnpj, endereco }: vêm do painel
 */
import { fileURLToPath } from "node:url";
import * as fontkit from "fontkit";
import PDFDocument from "pdfkit";

const [LARGURA, ALTURA, MARGEM] = [595.28, 841.89, 48], UTIL = LARGURA - MARGEM * 2;
const COR = { azul: "#12235A", laranja: "#FF6B1A", suave: "#52608C", claro: "#F1F4FB", linha: "#C9D5F5", gelo: "#C9D5F5", branco: "#FFFFFF" };
const TOM = { certo: [COR.branco, COR.azul], espera: ["#33437C", COR.branco], alerta: [COR.laranja, COR.azul] };
const VALOR = 122, DATA = 54;

/** As letras da marca têm o peso variável: cada peso vira uma letra própria. O nome diferente impede o PDF de juntar duas em uma. */
const abrir = (arquivo, wght, nome) => Object.defineProperty(fontkit.openSync(fileURLToPath(new URL(`./fontes/${arquivo}.woff2`, import.meta.url))).getVariation({ wght }), "postscriptName", { value: nome });
let letras;
const LETRAS = () => (letras ??= { titulo: abrir("bricolage", 700, "PontoTitulo"), texto: abrir("instrument", 400, "PontoTexto"), forte: abrir("instrument", 600, "PontoForte") });
/** O que a letra não tem sairia como um quadrado vazio. */
export function limpar(v) {
  const { texto } = LETRAS();
  return [...String(v ?? "").normalize("NFC").replace(/\s+/g, " ")].filter((c) => c === " " || texto.hasGlyphForCodePoint(c.codePointAt(0))).join("").replace(/ +/g, " ").trim();
}

function marca(d, x, y, escala, cor) {
  d.save().translate(x, y).scale(escala);
  d.path("M14 24v10a18 18 0 0 0 36 0V24").lineWidth(12).lineCap("round").stroke(cor);
  d.circle(32, 18, 9).fill(COR.laranja).restore();
}
/** Diminui a letra até o texto caber em uma linha. */
function caber(d, letra, texto, largura, maior, menor) {
  let n = maior;
  d.font(letra);
  while (n > menor && d.fontSize(n).widthOfString(texto) > largura) n -= 1;
  return d.fontSize(n), n;
}

class Papel {
  constructor(doc) {
    this.doc = doc;
    this.d = new PDFDocument({ size: "A4", margin: MARGEM, bufferPages: true, lang: "pt-BR", displayTitle: true, info: { Title: limpar(doc.titulo), Author: "Ponto União", Creator: "Ponto União" } });
    for (const [nome, letra] of Object.entries(LETRAS())) this.d.registerFont(nome, letra);
    this.pe = [doc.rodape, doc.contato].map(limpar).filter(Boolean).join("\n");
    this.topoDoPe = ALTURA - 34 - Math.max(11, this.pe ? this.letra("texto", 8.5).heightOfString(this.pe, { width: UTIL - 90 }) : 0);
    this.fim = this.topoDoPe - 22;
  }
  letra(nome, tamanho, cor) { this.d.font(nome).fontSize(tamanho); return cor ? this.d.fillColor(cor) : this.d; }
  escrever(t, x, y, opcoes) { this.d.text(t, x, y, opcoes); return this.d.y; }

  /** A faixa azul do alto. Só na primeira página. */
  capa() {
    const { d, doc } = this, e = doc.emissor ?? {}, meio = MARGEM + 200, direita = { width: UTIL - 200, align: "right" };
    const quem = [e.razao, e.cnpj && `CNPJ ${e.cnpj}`, e.endereco].map(limpar).filter(Boolean);
    let y = 40;
    const alturas = quem.map((t, i) => this.letra(i ? "texto" : "forte", 8.5).heightOfString(t, direita) + 2);
    const titulo = limpar(doc.titulo), valor = limpar(doc.destaque?.[1]), selo = limpar(doc.selo?.texto);
    const inicio = Math.max(100, y + alturas.reduce((t, a) => t + a, 0) + 22);
    const alturaTitulo = this.letra("titulo", 25).heightOfString(titulo, { width: UTIL, lineGap: -2 });
    const altura = inicio + alturaTitulo + (valor ? 68 : selo ? 38 : 0) + 24;
    d.rect(0, 0, LARGURA, altura).fill(COR.azul);
    marca(d, MARGEM - 5, 32, 0.62, COR.branco);
    this.letra("titulo", 16, COR.branco).text("ponto união", MARGEM + 36, 43, { lineBreak: false });
    quem.forEach((t, i) => { this.letra(i ? "texto" : "forte", 8.5, i ? COR.gelo : COR.branco); this.escrever(t, meio, y, direita); y += alturas[i]; });
    this.letra("titulo", 25, COR.branco).text(titulo, MARGEM, inicio, { width: UTIL, lineGap: -2 });
    y = inicio + alturaTitulo + 12;
    if (valor) {
      this.letra("texto", 9.5, COR.gelo).text(limpar(doc.destaque[0]), MARGEM, y, { lineBreak: false });
      caber(d, "titulo", valor, UTIL - 190, 32, 16);
      d.fillColor(COR.branco).text(valor, MARGEM, y + 14, { lineBreak: false });
    }
    if (selo) {
      const [fundo, cor] = TOM[doc.selo.tom] ?? TOM.certo, w = Math.min(180, this.letra("forte", 10).widthOfString(selo) + 26), sy = y + (valor ? 24 : 2);
      d.roundedRect(valor ? LARGURA - MARGEM - w : MARGEM, sy, w, 24, 12).fill(fundo);
      d.fillColor(cor).text(selo, (valor ? LARGURA - MARGEM - w : MARGEM) + 13, sy + 6, { lineBreak: false });
    }
    this.y = altura + 24;
  }
  novaPagina() {
    const { d } = this;
    d.addPage();
    marca(d, MARGEM - 5, 26, 0.42, COR.azul);
    const t = limpar(this.doc.titulo); caber(d, "forte", t, UTIL - 40, 10, 6);
    d.fillColor(COR.suave).text(t, MARGEM + 30, 36, { lineBreak: false });
    d.moveTo(MARGEM, 62).lineTo(MARGEM + UTIL, 62).lineWidth(0.75).stroke(COR.linha);
    this.y = 80;
  }
  /** Abre página se o pedaço não couber. Devolve se abriu. */
  pedir(altura) { if (this.y + altura <= this.fim) return false; this.novaPagina(); return true; }

  campos() {
    const cheios = (this.doc.campos ?? []).map(([n, v]) => [limpar(n), limpar(v)]).filter(([, v]) => v);
    if (!cheios.length) return;
    const { d } = this, vao = 20, dentro = UTIL - 36, meia = (dentro - vao) / 2;
    const medir = (v, w) => this.letra("forte", 11).heightOfString(v, { width: w }) + 14;
    // O comprido ocupa a linha inteira; os outros vão de dois em dois.
    const filas = [];
    for (const c of cheios) {
      const inteiro = this.letra("forte", 11).widthOfString(c[1]) > meia * 1.6, ultima = filas.at(-1);
      if (!inteiro && ultima?.length === 1 && !ultima.inteiro) ultima.push(c); else filas.push(Object.assign([c], { inteiro }));
    }
    const alturas = filas.map((f) => Math.max(...f.map(([, v]) => medir(v, f.inteiro ? dentro : meia))) + 12);
    const total = alturas.reduce((t, a) => t + a, 0) + 22;
    this.pedir(total);
    d.roundedRect(MARGEM, this.y, UTIL, total, 14).fill(COR.claro);
    let y = this.y + 17;
    filas.forEach((f, i) => {
      f.forEach(([nome, valor], j) => {
        const x = MARGEM + 18 + j * (meia + vao), width = f.inteiro ? dentro : meia;
        this.letra("texto", 9, COR.suave).text(nome, x, y, { width, lineBreak: false });
        this.letra("forte", 11, COR.azul).text(valor, x, y + 13, { width });
      });
      y += alturas[i];
    });
    this.y += total + 24;
  }
  tituloDoBloco(b, depois = 40) {
    const t = limpar(b.titulo), v = limpar(b.valor);
    if (!t) return;
    const width = UTIL - (v ? VALOR + 10 : 0), altura = this.letra("titulo", 14).heightOfString(t, { width });
    this.pedir(altura + 12 + depois);
    this.letra("titulo", 14, COR.azul).text(t, MARGEM, this.y, { width });
    if (v) { caber(this.d, "forte", v, VALOR, 11, 7); this.d.text(v, MARGEM + UTIL - VALOR, this.y + 2, { width: VALOR, align: "right", lineBreak: false }); }
    this.y += altura + 8;
  }
  linha({ data, texto, apoio, valor }) {
    const { d } = this, [dia, t, a, v] = [data, texto, apoio, valor].map(limpar);
    const x = MARGEM + (dia ? DATA : 0), width = UTIL - (dia ? DATA : 0) - (v ? VALOR + 10 : 0);
    const ht = this.letra("forte", 10.5).heightOfString(t || " ", { width }), ha = a ? this.letra("texto", 9).heightOfString(a, { width }) + 2 : 0, altura = ht + ha + 16;
    // No alto da página, o risco do cabeçalho já separa.
    if (!this.pedir(altura)) d.moveTo(MARGEM, this.y).lineTo(MARGEM + UTIL, this.y).lineWidth(0.75).stroke(COR.linha);
    const y = this.y + 8;
    if (dia) this.letra("texto", 10, COR.suave).text(dia, MARGEM, y, { width: DATA - 6, lineBreak: false });
    this.letra("forte", 10.5, COR.azul).text(t, x, y, { width });
    if (a) this.letra("texto", 9, COR.suave).text(a, x, y + ht + 2, { width });
    if (v) { caber(d, "forte", v, VALOR, 10.5, 7); d.fillColor(COR.azul).text(v, MARGEM + UTIL - VALOR, y, { width: VALOR, align: "right", lineBreak: false }); }
    this.y += altura;
  }
  paragrafo(p) {
    for (const [t, item] of Array.isArray(p) ? p.map((x) => [x, true]) : [[p, false]]) {
      const texto = limpar(t), width = UTIL - (item ? 16 : 0), opcoes = { width, lineGap: 2.5 };
      if (!texto) continue;
      const altura = this.letra("texto", 10).heightOfString(texto, opcoes);
      this.pedir(Math.min(altura, 300));
      if (item) this.d.circle(MARGEM + 5, this.y + 6.5, 2.2).fill(COR.laranja);
      this.letra("texto", 10, COR.azul).text(texto, MARGEM + (item ? 16 : 0), this.y, opcoes);
      this.y += altura + (item ? 4 : 8);
    }
  }
  bloco(b) {
    const linhas = b.linhas ?? [], paragrafos = b.paragrafos ?? [];
    this.tituloDoBloco(b);
    if (b.texto) { this.pedir(20); this.letra("texto", 9.5, COR.suave); this.y = this.escrever(limpar(b.texto), MARGEM, this.y - 3, { width: UTIL }) + 8; }
    linhas.forEach((l) => this.linha(l));
    paragrafos.forEach((p) => this.paragrafo(p));
    if (!linhas.length && !paragrafos.length && b.vazio) { this.pedir(20); this.letra("texto", 10, COR.suave); this.y = this.escrever(limpar(b.vazio), MARGEM, this.y, { width: UTIL }); }
    this.y += 20;
  }
  somas() {
    const { d } = this, { somas = [], total } = this.doc, linhas = somas.map((s) => s.map(limpar)).filter(([, v]) => v), t = total?.map(limpar);
    if (!linhas.length && !t) return;
    const nome = UTIL - 36 - 170, alturas = linhas.map(([n]) => this.letra("texto", 10).heightOfString(n, { width: nome }) + 8);
    const caixa = alturas.reduce((a, b) => a + b, 0) + (t ? 40 : 0) + (linhas.length ? 20 : 4);
    this.pedir(caixa);
    d.roundedRect(MARGEM, this.y, UTIL, caixa, 14).fill(COR.claro);
    let y = this.y + (linhas.length ? 15 : 0);
    const valor = (v, letra, maior, topo) => { caber(d, letra, v, 165, maior, 8); d.fillColor(COR.azul).text(v, MARGEM + UTIL - 18 - 165, topo, { width: 165, align: "right", lineBreak: false }); };
    linhas.forEach(([n, v], i) => { this.letra("texto", 10, COR.suave).text(n, MARGEM + 18, y, { width: nome }); valor(v, "forte", 10.5, y); y += alturas[i]; });
    if (t) {
      if (linhas.length) d.moveTo(MARGEM + 18, y + 1).lineTo(MARGEM + UTIL - 18, y + 1).lineWidth(0.75).stroke(COR.linha);
      this.letra("titulo", 13, COR.azul).text(t[0], MARGEM + 18, y + 14, { width: nome, lineBreak: false }); valor(t[1], "titulo", 17, y + 11);
    }
    this.y += caixa + 18;
  }
  notas() {
    for (const [nota, cor] of [[this.doc.observacao, COR.azul], [this.doc.aviso, COR.suave]]) {
      const t = limpar(nota); if (!t) continue;
      this.pedir(this.letra("texto", 9.5).heightOfString(t, { width: UTIL, lineGap: 2 }));
      this.letra("texto", 9.5, cor); this.y = this.escrever(t, MARGEM, this.y, { width: UTIL, lineGap: 2 }) + 8;
    }
  }
  rodape() {
    const { d } = this, { start, count } = d.bufferedPageRange();
    for (let i = start; i < start + count; i++) {
      d.switchToPage(i); d.page.margins.bottom = 0; // sem isto, escrever no rodapé abriria outra página
      d.moveTo(MARGEM, this.topoDoPe - 10).lineTo(MARGEM + UTIL, this.topoDoPe - 10).lineWidth(0.75).stroke(COR.linha);
      this.letra("texto", 8.5, COR.suave).text(this.pe || "Ponto União", MARGEM, this.topoDoPe, { width: UTIL - 90 });
      d.text(`Página ${i + 1} de ${count}`, MARGEM, this.topoDoPe, { width: UTIL, align: "right", lineBreak: false });
    }
  }
}
/** Devolve o arquivo pronto, em um Buffer. */
export function papelPdf(doc) {
  const p = new Papel(doc), pedacos = [];
  const pronto = new Promise((ok, falhou) => { p.d.on("data", (x) => pedacos.push(x)).on("end", () => ok(Buffer.concat(pedacos))).on("error", falhou); });
  p.capa(); p.campos();
  (doc.blocos ?? []).forEach((b) => p.bloco(b));
  p.somas(); p.notas(); p.rodape();
  p.d.end();
  return pronto;
}
