/** Monta todos os PDFs com dados de exemplo em previa-pdfs/. Abra o index.html. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { EXEMPLOS_PDF } from "./pdfs-de-exemplo.js";
import { montarPdf } from "../src/templates/pdf/index.js";

const PASTA = new URL("../previa-pdfs/", import.meta.url), CASO = { normal: "normal", "sem-dados": "sem dados", extremo: "dados extremos" };
rmSync(PASTA, { recursive: true, force: true }); mkdirSync(PASTA, { recursive: true });
const lista = [];
for (const { modelo, caso, dados } of EXEMPLOS_PDF) {
  const inicio = performance.now(), pdf = await montarPdf(modelo, dados), arquivo = `${modelo}-${caso}.pdf`;
  writeFileSync(new URL(arquivo, PASTA), pdf);
  lista.push({ arquivo, nome: modelo[0].toUpperCase() + modelo.slice(1), caso: CASO[caso] ?? caso });
  console.log(`${arquivo}: ${Math.round(pdf.length / 1024)} KB, ${Math.round(performance.now() - inicio)} ms`);
}
writeFileSync(new URL("index.html", PASTA), `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PDFs do Ponto União</title>
<style>*{box-sizing:border-box}body{margin:0;height:100dvh;display:grid;grid-template-columns:260px 1fr;font:16px/1.45 system-ui,sans-serif;background:#f1f4fb;color:#12235a}nav{overflow:auto;background:#fff;padding:16px 12px}
button{display:block;width:100%;min-height:44px;text-align:left;padding:8px 12px;border:0;border-radius:12px;background:none;font:inherit;color:inherit;cursor:pointer}button:hover{background:#f1f4fb}button[aria-current]{background:#12235a;color:#fff}iframe{border:0;width:100%;height:100%}
@media(max-width:760px){body{grid-template-columns:1fr;grid-template-rows:auto 1fr}nav{display:flex}button{width:auto;flex:none}}</style><nav></nav><iframe title="PDF"></iframe>
<script>const L=${JSON.stringify(lista)},n=document.querySelector("nav"),f=document.querySelector("iframe");const ver=(b,x)=>{n.querySelectorAll("button").forEach(y=>y.removeAttribute("aria-current"));b.setAttribute("aria-current","true");f.src=x.arquivo+"#view=FitH"};
L.forEach((x,i)=>{const b=document.createElement("button");b.textContent=x.nome+", "+x.caso;b.onclick=()=>ver(b,x);n.append(b);if(!i)ver(b,x)})</script></html>`);
console.log(new URL("index.html", PASTA).pathname);
