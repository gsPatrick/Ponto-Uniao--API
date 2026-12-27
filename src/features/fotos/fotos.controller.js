import { lidosDe } from "../avisos/avisos-eventos.service.js";
import { abrirFoto, abrirLogoDoConvite } from "./foto-abrir.service.js";
import { camposDaFoto } from "./foto-endereco.service.js";
import { ajustarFoto, removerFoto, salvarFoto } from "./foto-guardar.service.js";

const dono = (req) => ({ contaId: req.conta.id, empresaId: req.empresa?.id, equipe: req.conta.tipo === "equipe" });
export const mostrarFoto = (res, { mime, conteudo }) => res.set({ "Content-Type": mime, "Cache-Control": "private, max-age=3600", "Content-Security-Policy": "sandbox; default-src 'none'" }).send(conteudo);

export const trocar = async (req, res) => res.json(await salvarFoto(dono(req), req.imagem, req.valido.query));
export const ajustar = async (req, res) => res.json(await ajustarFoto(dono(req), req.valido.body));
export const remover = async (req, res) => { await removerFoto(dono(req)); res.status(204).end(); };
export const abrir = async (req, res) => mostrarFoto(res, await abrirFoto({ conta: req.conta, gestor: req.gestor }, req.valido.params.id, req.valido.params.tamanho));
export const abrirMinha = async (req, res) => mostrarFoto(res, await abrirFoto({ conta: req.conta }, req.valido.params.id, "inteira"));
/** `lidos`: os avisos do sino que esta pessoa já viu. `nome` vazio: a tela usa o e-mail até a pessoa escrever. */
export const euDaEquipe = async (req, res) => res.json({ id: req.conta.id, email: req.conta.email, nome: req.conta.preferencias.nome ?? "", dono: req.conta.donoEquipe, lidos: await lidosDe(req.conta.id), ...(await camposDaFoto(dono(req))) });
export const abrirDoConvite = async (req, res) => mostrarFoto(res, await abrirLogoDoConvite(req.valido.params.token, req.valido.params.tamanho));
