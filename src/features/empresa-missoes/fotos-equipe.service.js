import { fotosDePessoas } from "../fotos/foto-endereco.service.js";

/** Põe a foto de cada pessoa da equipe, com uma consulta só para a lista inteira. */
export async function comFotos(missoes) {
  const fotos = await fotosDePessoas(missoes.flatMap((m) => m.people.map((p) => p.id)));
  return missoes.map((m) => ({ ...m, people: m.people.map((p) => ({ ...p, foto: fotos.get(p.id) ?? "" })) }));
}
