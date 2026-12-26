import { enviarPlanilha } from "../../utils/planilha.js";
import { cancelarMissao, editarMissao } from "./editar.service.js";
import { desfazerFalta } from "./desfazer-falta.service.js";
import { marcarFalta } from "./falta.service.js";
import { comFotos } from "./fotos-equipe.service.js";
import * as horas from "./horas.service.js";
import { diasComMissao, listarMissoes, verCodigo, verMissao } from "./lista-empresa.service.js";
import { planilhaDeMissoes } from "./planilha.service.js";
import * as presenca from "./presenca.service.js";
import { verPrevia } from "./previa.service.js";
import { publicarMissoes } from "./publicar.service.js";

const responder = async (res, missao) => res.json((await comFotos([await missao]))[0]);

export const publicar = async (req, res) => res.status(201).json(await publicarMissoes(req.gestor, req.empresa, req.valido.body, req.ip));
export const previa = async (req, res) => res.json(await verPrevia(req.gestor, req.empresa, req.valido.body));
export const listar = async (req, res) => { const lista = await listarMissoes(req.gestor, req.valido.query); res.json({ ...lista, itens: await comFotos(lista.itens) }); };
export const baixar = async (req, res) => enviarPlanilha(res, "ponto-uniao-missoes.csv", await planilhaDeMissoes(req.gestor, req.valido.query));
export const dias = async (req, res) => res.json(await diasComMissao(req.gestor, req.valido.query.unidade));
export const ver = (req, res) => responder(res, verMissao(req.gestor, req.valido.params.id));
export const codigo = async (req, res) => res.json(await verCodigo(req.gestor, req.valido.params.id));
export const editar = (req, res) => responder(res, editarMissao(req.gestor, req.valido.params.id, req.valido.body, req.ip));
export const cancelar = (req, res) => responder(res, cancelarMissao(req.gestor, req.valido.params.id, req.valido.body, req.ip));

export const confirmarVarias = (req, res) => responder(res, horas.confirmarVarias(req.gestor, req.valido.params.id, req.valido.body.pessoas, req.feito));
export const confirmar = (req, res) => responder(res, horas.confirmarHoras(req.gestor, req.valido.params, req.feito));
export const informar = (req, res) => responder(res, horas.informarHoras(req.gestor, req.valido.params, req.valido.body, req.feito));
export const propor = (req, res) => responder(res, horas.proporHoras(req.gestor, req.valido.params, req.valido.body, req.feito));
export const aceitar = (req, res) => responder(res, horas.aceitarHorario(req.gestor, req.valido.params, req.feito));
export const faltou = (req, res) => responder(res, marcarFalta(req.gestor, req.valido.params, req.feito));
export const naoFaltou = (req, res) => responder(res, desfazerFalta(req.gestor, req.valido.params, req.feito, req.ip));
export const entrada = (req, res) => responder(res, presenca.liberarEntrada(req.gestor, req.valido.params, req.feito));
export const saida = (req, res) => responder(res, presenca.registrarSaida(req.gestor, req.valido.params, req.feito));
export const extra = (req, res) => responder(res, presenca.pedirExtra(req.gestor, req.valido.params, req.valido.body.hours, req.feito));
export const negada = (req, res) => responder(res, presenca.responderNegada(req.gestor, req.valido.params, req.valido.body.ok, req.feito));
export const avaliar = (req, res) => responder(res, presenca.avaliarPessoa(req.gestor, req.valido.params, req.valido.body, req.feito));
