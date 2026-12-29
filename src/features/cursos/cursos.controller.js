import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import express from "express";
import { log } from "../../utils/log.js";
import { concluirCurso, listarCursos } from "./cursos.service.js";
import { carteiraDe, confirmarCarteira, prepararCarteira } from "./carteira.service.js";
import * as arquivos from "./aulas-arquivos.service.js";
import { concluirAula, verCurso } from "./aulas.service.js";
import * as turmas from "../turmas/turmas-inscrever.service.js";

export const listar = async (req, res) => {
  const [cursos, carteira] = await Promise.all([listarCursos(req.conta), req.conta.tipo === "autonomo" ? carteiraDe(req.conta.id) : null]);
  res.json({ ...cursos, carteira });
};
export const concluir = async (req, res) => res.json(await concluirCurso(req.conta, req.valido.params.id, req.feito));
export const carteira = async (req, res) => res.json({ carteira: await carteiraDe(req.conta.id) });
export const prepararEnvioDaCarteira = async (req, res) => res.status(201).json(await prepararCarteira(req.conta));
export const enviarCarteira = async (req, res) => res.json(await confirmarCarteira(req.conta, req.valido.body));
export const inscrever = async (req, res) => res.json({ turma: await turmas.inscrever(req.conta, req.valido.params.id) });
export const desistir = async (req, res) => res.json({ turma: await turmas.desistir(req.conta, req.valido.params.id) });
export const ver = async (req, res) => res.json(await verCurso(req.conta, req.valido.params.id));
export const aula = async (req, res) => res.json(await concluirAula(req.conta, req.valido.params.id, req.valido.params.aula, req.feito));
export const prepararArquivo = async (req, res) => res.status(201).json(await arquivos.prepararArquivo(req.conta));
export const prepararVideo = async (req, res) => res.status(201).json(await arquivos.prepararVideo(req.conta, req.valido.body));
export const lerParte = express.raw({ type: () => true, limit: arquivos.PARTE });
export const receberParte = async (req, res) => { await arquivos.receberParte(req.conta, req.valido.params.id, req.valido.params.n, req.body); res.status(204).end(); };
export const concluirVideo = async (req, res) => res.json(await arquivos.concluirVideo(req.conta, req.valido.params.id));
/** O vídeo é pedido aos trechos (Range): sem isto, o iPhone não toca, e ninguém consegue pular. */
async function mostrar(req, res, { mime, tamanho, partes }) {
  const pedido = /^bytes=(\d*)-(\d*)$/.exec(req.get("range") ?? "");
  let de = 0, ate = tamanho - 1;
  if (pedido && (pedido[1] || pedido[2])) {
    if (pedido[1]) { de = Number(pedido[1]); if (pedido[2]) ate = Math.min(ate, Number(pedido[2])); } else de = Math.max(0, tamanho - Number(pedido[2]));
    if (de > ate) return res.status(416).set("Content-Range", `bytes */${tamanho}`).end();
    res.status(206).set("Content-Range", `bytes ${de}-${ate}/${tamanho}`);
  }
  // O leitor de PDF do navegador não abre com o CSP fechado; o tipo já foi conferido no envio.
  if (mime === "application/pdf") res.removeHeader("Content-Security-Policy"); else res.set("Content-Security-Policy", "sandbox; default-src 'none'");
  res.set({ "Content-Type": mime, "Content-Length": String(ate - de + 1), "Content-Disposition": "inline", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" });
  if (req.method === "HEAD") return res.end();
  // Um pedaço por vez na memória. Fechar o vídeo no meio é normal, e não é erro.
  await pipeline(Readable.from(arquivos.pedacos(partes, de, ate), { highWaterMark: 1 }), res).catch((e) => { if (e.code !== "ERR_STREAM_PREMATURE_CLOSE") { log.warn({ motivo: e.message }, "o arquivo da aula parou no meio"); res.destroy(); } });
}
export const abrirArquivo = async (req, res) => mostrar(req, res, await arquivos.abrirArquivo(req.valido.params.id));
export const abrirArquivoDaEquipe = async (req, res) => mostrar(req, res, await arquivos.abrirArquivo(req.valido.params.id, { daEquipe: true }));
