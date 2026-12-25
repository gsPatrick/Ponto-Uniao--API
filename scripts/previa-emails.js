/** Monta todos os e-mails com dados de exemplo em previa-emails/. Abra o index.html. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { EXEMPLOS_EMAIL, EXTREMOS_EMAIL } from "../src/templates/email/exemplos.js";
import { montarEmail } from "../src/utils/email-html.js";

const PASTA = new URL("../previa-emails/", import.meta.url);
rmSync(PASTA, { recursive: true, force: true }); mkdirSync(PASTA, { recursive: true });
const lista = [...EXEMPLOS_EMAIL, ...EXTREMOS_EMAIL].map((x, i) => {
  const { assunto, texto, html } = montarEmail(x.modelo, x.dados);
  const arquivo = `${String(i + 1).padStart(2, "0")}-${x.modelo}${x.extra ? `-${x.extra.normalize("NFD").replace(/[^\w]+/g, "-")}` : ""}.html`;
  writeFileSync(new URL(arquivo, PASTA), html);
  return { grupo: x.grupo, quando: x.quando, extra: x.extra, modelo: x.modelo, arquivo, assunto, texto, html };
});
const json = JSON.stringify(lista).replace(/</g, "\\u003c");
writeFileSync(new URL("index.html", PASTA), `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>E-mails do Ponto União</title>
<style>
*{box-sizing:border-box}body{margin:0;height:100dvh;display:grid;grid-template-columns:300px 1fr;font:16px/1.45 "Instrument Sans",system-ui,sans-serif;background:#f1f4fb;color:#12235a}
nav{overflow:auto;background:#fff;padding:22px 14px 40px;scrollbar-width:thin}nav h2{font-size:15px;font-weight:600;color:#52608c;margin:22px 12px 6px}nav h2:first-child{margin-top:0}
nav button{display:block;width:100%;text-align:left;padding:10px 12px;border:0;border-radius:12px;background:none;font:inherit;color:inherit;cursor:pointer}nav button:hover{background:#f1f4fb}nav button[aria-current]{background:#12235a;color:#fff}
main{display:grid;grid-template-rows:auto 1fr;min-width:0;min-height:0}header{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;justify-content:space-between;padding:16px 26px;background:#fff;border-left:1px solid #c9d4ec;border-bottom:1px solid #c9d4ec}
h1{font-size:19px;line-height:1.3;margin:0;overflow-wrap:anywhere}header p{margin:2px 0 0;color:#52608c}header>div:first-child{flex:1 1 320px;min-width:0}.b{display:flex;gap:8px;flex-wrap:wrap}.b button{min-height:44px;padding:0 18px;border-radius:99px;border:1px solid #c9d4ec;background:#fff;font:inherit;color:inherit;cursor:pointer}.b button[aria-pressed=true]{background:#dfe7f7;border-color:#dfe7f7}.b #mais{background:#ff7a2b;border-color:#ff7a2b;font-weight:600}
button:focus-visible{outline:3px solid #ff7a2b;outline-offset:2px}#v{min-height:0;display:grid;justify-items:center}iframe{border:0;width:100%;height:100%;background:#f1f4fb}.cel iframe{width:390px;box-shadow:0 0 0 1px #c9d4ec}
@media(max-width:860px){body{grid-template-columns:1fr;grid-template-rows:auto 1fr}nav{display:flex;padding:10px;gap:4px}nav h2{display:none}nav button{flex:none;width:auto}}
</style><nav></nav><main><header><div><h1></h1><p></p></div><div class="b"><button id="cel" aria-pressed="false">Celular</button><button id="esc" aria-pressed="false">Modo escuro</button><button id="menos">Anterior</button><button id="mais">Próximo</button></div></header><div id="v"><iframe title="E-mail"></iframe></div></main>
<script>const L=${json};let n=Math.min(Math.max((+location.hash.slice(1)||1)-1,0),L.length-1),esc=false;const q=s=>document.querySelector(s),nav=q("nav");let g="";
L.forEach((x,i)=>{if(x.grupo!==g){g=x.grupo;const h=document.createElement("h2");h.textContent=g;nav.append(h)}const b=document.createElement("button");b.textContent=x.assunto.length>58?x.assunto.slice(0,56)+"…":x.assunto;if(x.extra)b.textContent+=" ("+x.extra+")";b.onclick=()=>ver(i);x.b=b;nav.append(b)});
function ver(i){n=(i+L.length)%L.length;const x=L[n];L.forEach(y=>y.b.removeAttribute("aria-current"));x.b.setAttribute("aria-current","true");x.b.scrollIntoView({block:"nearest"});q("h1").textContent=x.assunto;q("header p").textContent=(n+1)+" de "+L.length+". "+x.quando+".";q("iframe").srcdoc=esc?x.html.replace("(prefers-color-scheme: dark)","all"):x.html.replace("(prefers-color-scheme: dark)","not all");history.replaceState(0,"","#"+(n+1))}
q("#mais").onclick=()=>ver(n+1);q("#menos").onclick=()=>ver(n-1);q("#cel").onclick=e=>e.target.setAttribute("aria-pressed",q("#v").classList.toggle("cel"));q("#esc").onclick=e=>{esc=!esc;e.target.setAttribute("aria-pressed",esc);ver(n)};
addEventListener("keydown",e=>{if(e.key==="ArrowRight"||e.key==="ArrowDown")ver(n+1);if(e.key==="ArrowLeft"||e.key==="ArrowUp")ver(n-1)});ver(n)</script></html>`);
console.log(`${lista.length} e-mails. Maior: ${Math.max(...lista.map((x) => Math.round(Buffer.byteLength(x.html) / 1024)))} KB.\n${new URL("index.html", PASTA).pathname}`);
