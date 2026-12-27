/**
 * A Efí atrás da interface de pagamento (providers/pagamentos). Documentação dela: https://dev.efipay.com.br/docs/api-pix/
 * Só cuida de registro que nasceu automático, com a credencial dele. Ver Maturacao/17-modo-financeiro.md.
 *
 * Duas regras que não podem mudar:
 * 1. Dúvida nunca vira "falhou". "Falhou" devolve o dinheiro para a carteira, e a pessoa receberia outra vez.
 * 2. O valor é o que a consulta diz, nunca o do aviso.
 */
import { randomBytes } from "node:crypto";
import { naoPermitido } from "../../../utils/app-error.js";
import { agora } from "../../../utils/relogio.js";
import { lerAvisoDaEfi } from "./aviso.js";
import { ErroDaEfi, criarCliente } from "./http.js";
import { idEnvioDe, txidDe } from "./ids.js";

export { ErroDaEfi } from "./http.js";
/** As permissões que a aplicação precisa ter na Efí. Nenhuma a mais. */
export const ESCOPOS = ["cob.write", "cob.read", "pix.read", "pix.send", "gn.pix.send.read", "webhook.write", "webhook.read", "gn.balance.read"];
/** Só estes são culpa da chave da pessoa. Os outros (saldo, limite, a nossa conta) são da equipe resolver: o Pix continua esperando. */
const DA_CHAVE = { chave_favorecido_nao_encontrada: "O banco não encontrou esta chave Pix.", chave_nao_pertence_ao_documento: "Esta chave Pix não está no CPF da pessoa." };
const SITUACAO_PIX = { REALIZADO: "pago", NAO_REALIZADO: "falhou" };

const emTexto = (centavos) => (centavos / 100).toFixed(2);
/** "110.00" vira 11000. Outro formato é resposta em que não dá para confiar. */
function emCentavos(v) {
  const m = String(v).match(/^(\d{1,10})\.(\d{2})$/);
  if (!m) throw new ErroDaEfi("resposta-ilegivel");
  return Number(m[1]) * 100 + Number(m[2]);
}
/** Só o que o banco concluiu. Lista que não dá para ler não vira valor. */
const queVoltou = (lista) => (Array.isArray(lista) ? lista.filter((d) => d?.status === "DEVOLVIDO").reduce((t, d) => t + emCentavos(d.valor), 0) : 0);
const quando = (v) => { const d = new Date(v ?? NaN); return Number.isNaN(d.getTime()) ? null : d; };
const chaveDoPix = (tipo, chave) => (tipo === "celular" ? `+55${chave.replace(/\D/g, "")}` : chave);

export function criarEfi(credencial, opcoes) {
  const { chavePix, segredoDoAviso } = credencial, cliente = criarCliente(credencial, opcoes);
  const ver = (txid) => cliente.chamar("GET", `/v2/cob/${txid}`);

  async function criarCobranca({ id, metodo, centavos, venceEm, descricao }) {
    if (metodo !== "pix") throw naoPermitido("so-pix", "Por enquanto, só dá para pagar por Pix.");
    const txid = txidDe(id), segundos = Math.max(60, Math.floor((new Date(venceEm) - agora()) / 1000));
    let c;
    try {
      c = await cliente.chamar("PUT", `/v2/cob/${txid}`, { calendario: { expiracao: segundos }, valor: { original: emTexto(centavos) }, chave: chavePix, solicitacaoPagador: String(descricao ?? "").slice(0, 140) });
    } catch (e) {
      if (e.status !== 409) throw e; // sem resposta, a próxima tentativa chega aqui
      c = await ver(txid);
    }
    // Um código de outro valor, ou que paga outra conta, nunca chega à empresa.
    if (c.txid !== txid || c.chave !== chavePix || emCentavos(c.valor?.original) !== centavos || typeof c.pixCopiaECola !== "string" || !c.pixCopiaECola) throw new ErroDaEfi("resposta-trocada");
    return { codigo: c.pixCopiaECola, qr: c.pixCopiaECola };
  }
  async function consultarCobranca(id) {
    const txid = txidDe(id);
    let c;
    try { c = await ver(txid); } catch (e) { if (e.codigo === "cobranca_nao_encontrada") return { situacao: "aberta", centavos: null, em: null }; throw e; }
    if (c.txid !== txid) throw new ErroDaEfi("resposta-trocada");
    if (String(c.status).startsWith("REMOVIDA_")) return { situacao: "cancelada", centavos: null, em: null };
    const pix = (c.pix ?? []).filter((p) => p.txid === undefined || p.txid === txid);
    if (c.status !== "CONCLUIDA" || !pix.length) return { situacao: "aberta", centavos: null, em: null };
    return { situacao: "paga", centavos: pix.reduce((t, p) => t + emCentavos(p.valor), 0), em: quando(pix[0].horario), devolvido: pix.reduce((t, p) => t + queVoltou(p.devolucoes), 0) };
  }
  async function consultarPix(id) {
    const idEnvio = idEnvioDe(id);
    let p;
    try { p = await cliente.chamar("GET", `/v2/gn/pix/enviados/id-envio/${idEnvio}`); } catch (e) {
      if (e.status === 404) return { situacao: "desconhecido", motivo: "", em: null };
      throw e;
    }
    if (p.idEnvio !== idEnvio) throw new ErroDaEfi("resposta-trocada");
    const situacao = SITUACAO_PIX[p.status] ?? "enviando";
    return { situacao, centavos: emCentavos(p.valor), motivo: situacao === "falhou" ? "O banco não concluiu este Pix." : "", em: quando(p.horario?.liquidacao), ...(p.endToEndId && { fimAFim: String(p.endToEndId) }), devolvido: queVoltou(p.devolucoes) };
  }
  /** `cpf`: a Efí confere se a chave é mesmo desta pessoa, e recusa se não for. */
  async function enviarPix({ id, centavos, tipo, chave, cpf }) {
    const idEnvio = idEnvioDe(id);
    try {
      const p = await cliente.chamar("PUT", `/v3/gn/pix/${idEnvio}`, { valor: emTexto(centavos), pagador: { chave: chavePix, infoPagador: "Ponto União" }, favorecido: { chave: chaveDoPix(tipo, chave), ...(cpf && { cpf }) } });
      if (p.idEnvio !== idEnvio || emCentavos(p.valor) !== centavos) throw new ErroDaEfi("resposta-trocada");
      // O aceite não é o pagamento: quem diz que pagou é a consulta.
      return { situacao: "enviando", motivo: "", em: null };
    } catch (e) {
      // 409: este envio já existe. Vale o que aconteceu com ele.
      if (e.status === 409) { const p = await consultarPix(id); return p.situacao === "desconhecido" ? { situacao: "enviando", motivo: "", em: null } : p; }
      if (!Object.hasOwn(DA_CHAVE, e.codigo ?? "") || e.incerto) throw e;
      const p = await consultarPix(id);
      return p.situacao === "desconhecido" ? { situacao: "falhou", motivo: DA_CHAVE[e.codigo], em: null } : p;
    }
  }
  /** Não move dinheiro. Cada item diz o que foi conferido, no texto que o painel mostra. */
  async function testarConexao() {
    const itens = [], anotar = (item, ok, texto) => { itens.push({ item, ok, texto }); return ok; };
    const tentar = async (item, fazer, certo, errado) => { try { const r = await fazer(); anotar(item, true, typeof certo === "function" ? certo(r) : certo); return r; } catch (e) { anotar(item, false, errado(e)); return null; } };
    const fora = "A Efí não respondeu. Tente de novo em alguns minutos.";
    const escopos = await tentar("entrada", cliente.escopos, "A Efí aceitou o certificado e as chaves neste ambiente.", (e) => (e.incerto ? `${fora} Se continuar, confira se o certificado é deste ambiente.` : "A Efí recusou. Confira Client ID, Client Secret e se o certificado é deste ambiente."));
    if (!escopos) return { ok: false, itens };
    const faltam = ESCOPOS.filter((x) => !escopos.includes(x));
    anotar("permissoes", !faltam.length, faltam.length ? `Faltam permissões na aplicação da Efí: ${faltam.join(", ")}.` : "As permissões estão certas.");
    await tentar("saldo", async () => emCentavos((await cliente.chamar("GET", "/v2/gn/saldo"))?.saldo), "Deu para ler o saldo.", (e) => (e.incerto ? fora : "Não deu para ler o saldo."));
    // Um código de um centavo, que ninguém vê e é cancelado em seguida: só a dona da chave consegue criar.
    await tentar("chave", async () => {
      const txid = randomBytes(16).toString("hex");
      await cliente.chamar("PUT", `/v2/cob/${txid}`, { calendario: { expiracao: 60 }, valor: { original: "0.01" }, chave: chavePix });
      await cliente.chamar("PATCH", `/v2/cob/${txid}`, { status: "REMOVIDA_PELO_USUARIO_RECEBEDOR" }).catch(() => {}); // vence sozinho em um minuto
    }, "A chave Pix é desta conta e já pode receber.", (e) => (e.incerto ? fora : "A Efí não aceitou a chave Pix. Confira se ela é desta conta."));
    return { ok: itens.every((i) => i.ok), itens };
  }
  /**
   * Diz à Efí para onde mandar os avisos desta chave. Ela chama o endereço na hora, e é assim que sabemos que ele funciona.
   * Sem o certificado dela no nosso servidor da frente, quem prova a origem é o segredo no endereço: a Efí pede este cabeçalho para aceitar.
   */
  const cadastrarAviso = (webhookUrl) => cliente.chamar("PUT", `/v2/webhook/${encodeURIComponent(chavePix)}`, { webhookUrl }, { "x-skip-mtls-checking": "true" });
  return {
    nome: "efi", esperaEquipe: false, cadastrarAviso, criarCobranca, consultarCobranca, enviarPix, consultarPix, testarConexao,
    lerAviso: (aviso) => lerAvisoDaEfi(aviso, segredoDoAviso),
    /** Com o que a Efí prendeu: contestação de Pix (MED) e ordem judicial. Ela não documenta se esse valor já saiu de `saldo`. Sem o campo, zero. */
    saldoComBloqueio: async () => {
      const r = await cliente.chamar("GET", "/v2/gn/saldo?bloqueios=true"), b = r?.bloqueios, ler = (v) => (v == null ? 0 : emCentavos(v)), med = ler(b?.med), judicial = ler(b?.judicial);
      return { saldo: emCentavos(r?.saldo), med, judicial, bloqueado: Math.max(ler(b?.total), med + judicial) };
    },
    saldoNaConta: async () => emCentavos((await cliente.chamar("GET", "/v2/gn/saldo"))?.saldo),
    fechar: cliente.fechar,
  };
}
