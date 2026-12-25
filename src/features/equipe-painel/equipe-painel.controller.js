import { filas, tarefasComFalha } from "./filas.service.js";
import { numeros } from "./numeros.service.js";

export async function ver(req, res) {
  const periodo = req.valido.query;
  const [n, f, falhas] = await Promise.all([numeros(periodo), filas(), tarefasComFalha()]);
  res.json({ periodo, ...n, filas: f, tarefasComFalha: falhas });
}
export const verFilas = async (req, res) => res.json({ filas: await filas() });
