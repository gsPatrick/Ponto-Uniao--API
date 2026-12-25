/**
 * O aviso da Efí só diz para onde olhar. Ele não traz assinatura do conteúdo: quem prova é o segredo no endereço, o IP e, no servidor
 * da frente, o certificado dela. Por isso daqui saem só ids. Situação e valor vêm da consulta, nunca do aviso.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { AppError, invalido } from "../../../utils/app-error.js";
import { cobrancaDe, pixDe } from "./ids.js";

const POR_AVISO = 500;
const codigo = (v) => (/^[A-Za-z0-9]{1,40}$/.test(v ?? "") ? String(v) : "");
const igual = (a, b) => timingSafeEqual(...[a, b].map((v) => createHash("sha256").update(String(v ?? "")).digest()));

/** Devolve `[{ tipo, id }]`, sem repetir. Vazio é aviso de teste ou de algo que não é nosso: responda 200 e siga. */
export function lerAvisoDaEfi({ bruto, segredo }, certo) {
  if (!certo || !segredo || !igual(segredo, certo)) throw new AppError(401, "assinatura", "Aviso sem prova de origem.");
  let corpo; try { corpo = JSON.parse(bruto); } catch { throw invalido("aviso-invalido", "Aviso em formato desconhecido."); }
  const lista = Array.isArray(corpo?.pix) ? corpo.pix : [];
  if (lista.length > POR_AVISO) throw invalido("aviso-invalido", "Aviso em formato desconhecido.");
  const achados = new Map();
  for (const x of lista) {
    const envio = pixDe(x?.gnExtras?.idEnvio), cobranca = !x?.gnExtras?.idEnvio && cobrancaDe(x?.txid);
    // Pix nosso que voltou: vem com o nosso id ou só com o código do banco. A lista traz todas as devoluções dele.
    const voltas = Array.isArray(x?.devolucoes) ? x.devolucoes.slice(-20) : [], fim = codigo(x?.endToEndId);
    if (!cobranca && (envio || fim) && (voltas.length || x?.tipo === "DEVOLUCAO_RECEBIDA")) {
      for (const [i, d] of (voltas.length ? voltas : [{}]).entries()) { const id = `${envio ?? fim}/${codigo(d?.rtrId) || codigo(d?.id) || i + 1}`; achados.set(id, { tipo: "devolucao", id }); }
      continue;
    }
    if (envio) achados.set(envio, { tipo: "pix", id: envio }); else if (cobranca) achados.set(cobranca, { tipo: "cobranca", id: cobranca });
  }
  return [...achados.values()];
}
