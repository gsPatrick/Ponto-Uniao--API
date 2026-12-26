import { agenda } from "./agenda.service.js";
import { contaDoPeriodo } from "../equipe-dinheiro/equipe-conta.service.js";
import { abrirFotoParaEquipe } from "../fotos/foto-abrir.service.js";
import { mostrarFoto } from "../fotos/fotos.controller.js";
import { filas, tarefasComFalha } from "./filas.service.js";
import { numeros } from "./numeros.service.js";
import { registro } from "./registro.service.js";
import { NOTA_MIN, RECUSAS } from "../../config/conteudo/recusas.js";

export async function ver(req, res) {
  const periodo = req.valido.query;
  const [n, conta, f, falhas] = await Promise.all([numeros(periodo), contaDoPeriodo(periodo), filas(), tarefasComFalha()]);
  res.json({ periodo, ...n, conta, filas: f, tarefasComFalha: falhas });
}
export const verAgenda = async (req, res) => res.json(await agenda());
export const verFoto = async (req, res) => mostrarFoto(res, await abrirFotoParaEquipe(req.valido.params.id, req.valido.params.tamanho));
export const verFilas = async (req, res) => res.json({ filas: await filas() });
/** `texto` é o que a pessoa lê. `devolve`: o que valia antes volta. `notaMin`: letras da nota da equipe na suspeita. */
export const verRecusas = async (req, res) => res.json({ itens: RECUSAS.filter((r) => r.ligado).map(({ ligado: _, ...r }) => r), notaMin: NOTA_MIN });
export const verRegistro = async (req, res) => res.json(await registro(req.valido.query));
