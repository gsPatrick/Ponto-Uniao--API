/** A conversa com a Efí: certificado em toda chamada, token guardado na memória e nada de segredo em erro. */
import { Agent, request } from "node:https";
import { env } from "../../../config/env.js";

const ENDERECO = { producao: "https://pix.api.efipay.com.br", teste: "https://pix-h.api.efipay.com.br" };
const TEMPO_MS = 20_000, TAMANHO_MAX = 1_000_000, FOLGA_DO_TOKEN_MS = 60_000;

/**
 * `codigo` é o `nome` que a Efí manda, ou `sem-resposta`. O corpo, o endereço e os cabeçalhos ficam de fora: o erro vai para o log.
 * `status` 0 quer dizer que não sabemos se a Efí recebeu.
 */
export class ErroDaEfi extends Error {
  constructor(codigo, status = 0) { super(`Efí: ${codigo}${status ? ` (${status})` : ""}`); Object.assign(this, { name: "ErroDaEfi", codigo, status }); }
  /** Pode ter sido feito mesmo com erro: perguntar antes de repetir. */
  get incerto() { return this.status === 0 || this.status >= 500; }
}
const nomeDoErro = (corpo) => { const n = corpo?.nome ?? corpo?.error; return typeof n === "string" && /^[\w-]{1,60}$/.test(n) ? n : "recusado"; };

/** Só os testes trocam o endereço, e só eles chegam a uma Efí falsa. Desenvolvimento nunca fala com a produção. */
function enderecoDe(ambiente, falso) {
  if (falso) { if (!env.teste || !/^https:\/\/127\.0\.0\.1:\d+$/.test(falso)) throw new Error("endereço falso só nos testes"); return falso; }
  if (env.teste) throw new Error("teste nunca fala com a Efí de verdade");
  if (ambiente === "producao" && !env.producao) throw new Error("credencial de produção só funciona em produção");
  return ENDERECO[ambiente];
}
export function criarCliente({ ambiente, clientId, clientSecret, certificado, senhaCertificado = "" }, { endereco, ca, tempoMs = TEMPO_MS } = {}) {
  const base = new URL(enderecoDe(ambiente, endereco));
  const agente = new Agent({ pfx: Buffer.from(certificado, "base64"), passphrase: senhaCertificado, ca, keepAlive: true, maxSockets: 4, minVersion: "TLSv1.2" });
  let token = null, pedindo = null;
  /** O nome do erro vai para o log. Se a resposta devolver algo nosso nele, fica de fora. */
  const semSegredo = (nome) => ([clientId, clientSecret, senhaCertificado, token?.valor].some((s) => s && nome.includes(s)) ? "recusado" : nome);

  const mandar = (metodo, caminho, corpo, cabecalhos) => new Promise((certo, errado) => {
    const bruto = corpo === undefined ? null : JSON.stringify(corpo);
    const p = request(new URL(caminho, base), { method: metodo, agent: agente, headers: { accept: "application/json", ...(bruto && { "content-type": "application/json", "content-length": Buffer.byteLength(bruto) }), ...cabecalhos } }, (res) => {
      const partes = []; let tamanho = 0;
      res.on("data", (d) => { tamanho += d.length; if (tamanho > TAMANHO_MAX) p.destroy(new Error("grande")); else partes.push(d); });
      res.on("error", () => errado(new ErroDaEfi("sem-resposta")));
      res.on("end", () => {
        let dados = null; try { dados = JSON.parse(Buffer.concat(partes).toString("utf8")); } catch { /* o 504 deles vem em HTML */ }
        if (res.statusCode >= 200 && res.statusCode < 300 && (dados || res.statusCode === 204)) return certo(dados);
        errado(new ErroDaEfi(res.statusCode < 300 ? "resposta-ilegivel" : semSegredo(nomeDoErro(dados)), res.statusCode < 300 ? 0 : res.statusCode));
      });
    });
    // O prazo é da conversa inteira: resposta que pinga devagar não segura a tarefa.
    const prazo = setTimeout(() => p.destroy(new Error("tempo")), tempoMs);
    p.on("close", () => clearTimeout(prazo)).on("error", () => errado(new ErroDaEfi("sem-resposta")));
    p.end(bruto ?? undefined);
  });
  async function pedirToken() {
    const r = await mandar("POST", "/oauth/token", { grant_type: "client_credentials" }, { authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}` });
    if (typeof r?.access_token !== "string") throw new ErroDaEfi("resposta-ilegivel");
    return { valor: r.access_token, escopos: String(r.scope ?? "").split(/\s+/).filter(Boolean), ate: performance.now() + (Number(r.expires_in) || 0) * 1000 - FOLGA_DO_TOKEN_MS };
  }
  /** Vários pedidos juntos esperam o mesmo token. */
  async function entrar() {
    if (token && performance.now() < token.ate) return token;
    pedindo ??= pedirToken().then((t) => { token = t; return t; }).finally(() => { pedindo = null; });
    return pedindo;
  }
  async function chamar(metodo, caminho, corpo, cabecalhos) {
    const usado = await entrar(), ir = (t) => mandar(metodo, caminho, corpo, { ...cabecalhos, authorization: `Bearer ${t.valor}` });
    try { return await ir(usado); } catch (e) {
      if (e.status !== 401) throw e;
      if (token === usado) token = null; // 401 é recusa na porta: nada foi feito, então dá para repetir uma vez
      return ir(await entrar());
    }
  }
  return { chamar, escopos: async () => (await entrar()).escopos, fechar: () => agente.destroy() };
}
