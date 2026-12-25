import { filas, tarefasComFalha } from "./filas.service.js";
import { numeros } from "./numeros.service.js";
import { registro } from "./registro.service.js";
import { NOTA_MIN, RECUSAS } from "../../config/conteudo/recusas.js";

export async function ver(req, res) {
  const periodo = req.valido.query;
  const [n, f, falhas] = await Promise.all([numeros(periodo), filas(), tarefasComFalha()]);
  res.json({ periodo, ...n, filas: f, tarefasComFalha: falhas });
}
export const verFilas = async (req, res) => res.json({ filas: await filas() });
/** `texto` é o que a pessoa lê. `devolve`: o que valia antes volta. `notaMin`: letras da nota da equipe na suspeita. */
export const verRecusas = async (req, res) => res.json({ itens: RECUSAS.filter((r) => r.ligado).map(({ ligado: _, ...r }) => r), notaMin: NOTA_MIN });
export const verRegistro = async (req, res) => res.json(await registro(req.valido.query));
