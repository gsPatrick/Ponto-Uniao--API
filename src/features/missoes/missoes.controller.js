import * as codigo from "./codigo.service.js";
import * as combinados from "./combinados.service.js";
import * as entrada from "./entrada.service.js";
import * as horarios from "./horarios.service.js";
import * as reserva from "./reserva.service.js";
import { enviarPosicao } from "./posicao-na-missao.service.js";
import * as saida from "./saida.service.js";

/** Toda ação responde com a missão atualizada: a tela troca só aquele item. `req` leva conta, autonomo e feito. */
const acao = (fn, campo) => async (req, res) => {
  const { body } = req.valido;
  res.json(await fn(req, req.valido.params.id, campo ? body[campo] : body));
};
export const reservar = async (req, res) => res.status(201).json(await reserva.reservar(req, req.valido.params.id, req.valido.body));
export const cancelar = acao(reserva.cancelar);
export const confirmar = acao(reserva.confirmarPresenca);
export const conferirCodigo = acao(codigo.conferirCodigo);
export const entrar = acao(entrada.entrar);
export const sair = acao(saida.sair);
export const posicao = acao(enviarPosicao);
export const informar = acao(horarios.informarHorarios);
export const aceitar = acao(horarios.aceitarProposta);
export const revisar = acao(horarios.pedirRevisao);
export const atrasar = acao(combinados.avisarAtraso, "minutes");
export const negar = acao(combinados.contarEntradaNegada);
export const extra = acao(combinados.responderExtra, "ok");
export const avaliar = acao(combinados.avaliarLoja);
