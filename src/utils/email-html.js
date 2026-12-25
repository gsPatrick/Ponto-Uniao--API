/** Monta os e-mails de src/templates/email: um HTML curto por assunto, com a mesma moldura (_base.html). Os textos entram em [[campo]] e vêm da chave `emails`. */
import { readFileSync } from "node:fs";
import { EMAILS, TEXTOS_EMAIL } from "../config/conteudo/emails.js";
import { env } from "../config/env.js";

const PASTA = new URL("../templates/email/", import.meta.url);
const TITULO = "font-family:'Bricolage Grotesque',Helvetica,Arial,sans-serif;font-weight:700;color:#12235a;";
const CORPO = "font-family:'Instrument Sans',Helvetica,Arial,sans-serif;color:#12235a;";
const TABELA = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
export const PAINEL = { azul: "#12235a", laranja: "#ff7a2b", claro: "#dfe7f7" };

const lidos = new Map();
const ler = (nome) => { if (!lidos.has(nome)) lidos.set(nome, readFileSync(new URL(`${nome}.html`, PASTA), "utf8")); return lidos.get(nome); };

const HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapar = (v) => String(v).replace(/\u00a0/g, " ").replace(/[&<>"']/g, (c) => HTML[c]).replace(/(R\$|\d de) (?=[\da-zç])/g, "$1&nbsp;");
/** "e-mail", valor e data não quebram no meio. Só no texto, nunca dentro de uma etiqueta. */
const inteiro = (html) => html.replace(/(\be-mails?\b|R\$&nbsp;[\d.,]*\d|\b\d+ de&nbsp;[a-zç]+)(?=[^<>]*<)/g, '<span style="white-space:nowrap;">$&</span>');
const vazio = (v) => v === undefined || v === null || v === false || v === "" || (Array.isArray(v) && !v.length);

/** `{{x}}` mostra, `{{#x}}…{{/x}}` só se houver (ou repete, se for lista), `{{^x}}…{{/x}}` se não houver. */
function preencher(modelo, dados, filtro) {
  const trechos = modelo.replace(/\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g, (_, sinal, nome, dentro) => {
    const v = dados[nome];
    if (sinal === "^") return vazio(v) ? preencher(dentro, dados, filtro) : "";
    if (vazio(v)) return "";
    return Array.isArray(v) ? v.map((item) => preencher(dentro, { ...dados, ...item }, filtro)).join("") : preencher(dentro, dados, filtro);
  });
  return trechos.replace(/\{\{(\w+)\}\}/g, (_, nome) => {
    if (dados[nome] === undefined || dados[nome] === null) throw new Error(`E-mail sem o dado "${nome}".`);
    return filtro(dados[nome]);
  });
}

/** Leitor de e-mail pede tabela e estilo em cada peça. As etiquetas curtas dos templates viram isso aqui. */
const PECAS = [
  [/<h1>/g, `<h1 class="titulo tinta" style="margin:0 0 16px;${TITULO}font-size:36px;line-height:1.08;letter-spacing:-1px;overflow-wrap:anywhere;">`],
  [/<p class="menor">/g, `<p class="suave" style="margin:22px 0 0;${CORPO}font-size:15px;line-height:23px;color:#52608c;">`],
  [/<p>/g, `<p class="tinta" style="margin:0 0 16px;${CORPO}font-size:17px;line-height:26px;overflow-wrap:anywhere;">`],
  [/<linhas>/g, `<table ${TABELA} width="100%" style="margin:8px 0 24px;">`], [/<\/linhas>/g, "</table>"],
  [/<linha nome="([^"]*)">([\s\S]*?)<\/linha>/g, `<tr><td class="suave risco" valign="top" style="padding:14px 16px 14px 0;border-top:1px solid #c9d4ec;${CORPO}font-size:16px;line-height:24px;color:#52608c;">$1</td><td class="tinta risco" valign="top" align="right" style="padding:14px 0;border-top:1px solid #c9d4ec;${CORPO}font-size:16px;line-height:24px;font-weight:600;overflow-wrap:anywhere;">$2</td></tr>`],
  [/<assunto titulo="([^"]*)">([\s\S]*?)<\/assunto>/g, `<tr><td class="tinta risco" style="padding:16px 0;border-top:1px solid #c9d4ec;${CORPO}font-size:17px;line-height:25px;overflow-wrap:anywhere;"><b>$1</b><br><span class="suave" style="font-size:16px;color:#52608c;">$2</span></td></tr>`],
  [/<valor>([\s\S]*?)<\/valor>/g, `<p class="valor tinta" style="margin:0 0 20px;${TITULO}font-size:46px;line-height:52px;letter-spacing:-1.5px;">$1</p>`],
  [/<codigo>([\s\S]*?)<\/codigo>/g, `<table ${TABELA} width="100%" style="margin:8px 0 24px;"><tr><td class="caixa codigo tinta" align="center" bgcolor="#dfe7f7" style="background-color:#dfe7f7;border-radius:18px;padding:24px 0 24px 12px;${TITULO}font-size:46px;line-height:52px;letter-spacing:12px;">$1</td></tr></table>`],
  [/<nota>([\s\S]*?)<\/nota>/g, `<table ${TABELA} width="100%" style="margin:8px 0 24px;"><tr><td class="caixa tinta" bgcolor="#dfe7f7" style="background-color:#dfe7f7;border-radius:18px;padding:18px 22px;${CORPO}font-size:16px;line-height:24px;overflow-wrap:anywhere;">$1</td></tr></table>`],
  [/<lista>/g, `<table ${TABELA} style="margin:4px 0 22px;">`], [/<\/lista>/g, "</table>"],
  [/<item>([\s\S]*?)<\/item>/g, `<tr><td valign="top" style="padding:8px 14px 0 0;"><table ${TABELA}><tr><td width="10" height="10" bgcolor="#ff7a2b" style="width:10px;height:10px;font-size:0;line-height:0;border-radius:5px;background-color:#ff7a2b;">&nbsp;</td></tr></table></td><td class="tinta" style="padding:0 0 10px;${CORPO}font-size:17px;line-height:26px;">$1</td></tr>`],
  [/<botao href="([^"]*)">([\s\S]*?)<\/botao>/g, `<table ${TABELA} class="botao" bgcolor="#12235a" style="margin:8px 0 0;background-color:#12235a;border-radius:999px;border-collapse:separate;"><tr><td align="center" style="border-radius:999px;"><a href="$1" style="display:inline-block;padding:16px 30px;${CORPO}font-size:17px;line-height:24px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">$2</a></td></tr></table>`],
];
function vestir(corpo) {
  const pronto = PECAS.reduce((t, [de, para]) => t.replace(de, para), corpo);
  if (!corpo.trim().endsWith("</nota>")) return pronto;
  const i = pronto.lastIndexOf("margin:8px 0 24px;"); // no fim do cartão, a sobra é a do próprio cartão
  return `${pronto.slice(0, i)}margin:8px 0 0;${pronto.slice(i + 18)}`;
}

/** O mesmo e-mail só em texto, para quem não abre HTML. */
const emTexto = (corpo) => corpo
  .replace(/<botao href="([^"]*)">([\s\S]*?)<\/botao>/g, "\n$2: $1\n").replace(/<linha nome="([^"]*)">([\s\S]*?)<\/linha>/g, "$1: $2\n")
  .replace(/<assunto titulo="([^"]*)">([\s\S]*?)<\/assunto>/g, "$1\n$2\n\n").replace(/<item>/g, "- ").replace(/<\/(h1|p|nota|valor|codigo|item|linhas|lista)>/g, "\n\n").replace(/<[^>]+>/g, "")
  .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

function abrir(nome) {
  const [, topo, corpo] = ler(nome).match(/^<!--\n([\s\S]*?)-->\n([\s\S]*)$/);
  return { corpo, ...Object.fromEntries(topo.trim().split("\n").map((l) => { const i = l.indexOf(": "); return [l.slice(0, i), l.slice(i + 2)]; })) };
}

/** Os textos que valem para este modelo. Faltou um, saiu dele um dado sem o qual o e-mail não serve, ou entrou um que não é dele, como o código no assunto: vale o inicial. */
export function textosDe(modelo, textos = {}) {
  const inicial = TEXTOS_EMAIL[modelo], dele = textos[modelo] ?? {}, { chaves: deTodos = [], partes = [] } = EMAILS[modelo] ?? {};
  return Object.fromEntries(partes.map(([campo, , , { vazio: podeFaltar, pede = [], chaves = [] } = {}]) => {
    const t = dele[campo], serve = typeof t === "string" && (t || podeFaltar) && pede.every((k) => t.includes(`{${k}}`)) && [...t.matchAll(/\{([a-z]+)\}/gi)].every(([, k]) => deTodos.includes(k) || chaves.includes(k));
    return [campo, serve ? t : inicial[campo]];
  }));
}
const UM = { dias: "dia", horas: "hora", minutos: "minuto", meses: "mês" };
/** "{dias} dias" com 1 vira "1 dia", também no texto que a equipe escreveu. */
const noSingular = (textos, dados) => Object.fromEntries(Object.entries(textos).map(([campo, t]) => [campo, t.replace(/\{(\w+)\} (dias|horas|minutos|meses)\b/g, (tudo, k, varios) => (Number(dados[k]) === 1 ? `{${k}} ${UM[varios]}` : tudo))]));
/** Parágrafo que a equipe deixou vazio some, com a etiqueta. */
const semVazias = (corpo, textos) => corpo.replace(/<(p|nota|item)(?: [^>]*)?>\[\[(\w+)[^\]]*\]\]<\/\1>\n?/g, (tudo, _, campo) => (textos[campo] === "" ? "" : tudo)).replace(/<lista>\s*<\/lista>\n?/g, "");
/** [[campo]] vira o texto, com {dado} no lugar de {{dado}}. Em [[campo empresa]], {empresa} sai em negrito. Tudo o que foi digitado é escapado aqui: nunca vira etiqueta. */
const comTextos = (modelo, textos, html) => modelo.replace(/\[\[(\w+)([^\]]*)\]\]/g, (_, campo, fortes) => (textos[campo] ?? "").split(/(\{[a-z]+\})/).map((parte, i) => {
  const limpo = parte.replace(/[{}]/g, "");
  if (i % 2) return html && fortes.split(" ").includes(limpo) ? `<b>{{${limpo}}}</b>` : `{{${limpo}}}`;
  return html ? escapar(limpo) : limpo;
}).join(""));

/** Devolve `{ assunto, texto, html }`. Dado que falta é erro: melhor não enviar do que mandar um buraco. `textos`: a chave `emails`; sem ela, os iniciais. `contato`: a frase pronta para o rodapé. */
export function montarEmail(nome, dados = {}, { textos, contato = "" } = {}) {
  const area = dados.area ?? "autonomo", site = env.WEB_ORIGENS[0] ?? "";
  const seguranca = area === "equipe" ? "" : `${site}/${area}/configuracoes?topico=seguranca`; // a equipe ainda não tem painel
  const tudo = { ...dados, area, site, seguranca, autonomo: area === "autonomo", empresaArea: area === "empresa" };
  const m = abrir(nome), t = noSingular(textosDe(nome, textos), tudo), base = textosDe("moldura", textos), corpo = semVazias(m.corpo, t);
  const cru = (x) => preencher(x, tudo, String), escrito = (campo) => cru(comTextos(`[[${campo}]]`, t));
  const assunto = escrito("assunto").replace(/\s+/g, " ").trim();
  const cor = m.cor === "area" ? (area === "empresa" ? "laranja" : "azul") : m.cor;
  const moldura = {
    ...tudo, assunto, contato, previa: escrito("previa"), motivo: escrito("motivo"), cena: cru(m.cena), cor, corPainel: PAINEL[cor],
    marca: cor === "laranja" ? "empresa" : "autonomo", avisos: m.avisos ? `${site}/${area}/configuracoes?topico=avisos` : "",
  };
  // Antes de preencher: assim o que a pessoa escreveu nunca vira etiqueta.
  const conteudo = preencher(comTextos(vestir(corpo), t, true), tudo, escapar);
  const [antes, depois] = comTextos(ler("_base"), base, true).replace("{{espaco}}", "&#847;&zwnj;&nbsp;".repeat(60)).split("{{{conteudo}}}");
  const texto = `${preencher(comTextos(emTexto(corpo), t), tudo, String).replace(/\n{3,}/g, "\n\n").trim()}\n\n${moldura.motivo}${contato && `\n\n${preencher(comTextos("[[contato]]", base), moldura, String)}`}`;
  return { assunto, texto, html: preencher(antes, moldura, escapar) + inteiro(conteudo + preencher(depois, moldura, escapar)) };
}
