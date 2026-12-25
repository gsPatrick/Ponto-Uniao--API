/** Os cursos que a loja pode pedir são os que a equipe mantém, e não uma lista fixa. Curso nunca sai do ar: só ganha texto novo. */
import { invalido } from "../../utils/app-error.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { nomeCurso } from "./empresa-missoes.constants.js";

export async function nomesDosCursos() {
  const nomes = new Map((await conteudoAtual()).cursos.map((c) => [c.id, c.name]));
  return (id) => nomes.get(id) ?? nomeCurso(id) ?? "Curso";
}
/** Curso que não existe ninguém consegue fazer: a missão ficaria sem gente. */
export async function conferirCursos(trainings = []) {
  const { cursos } = await conteudoAtual();
  if (trainings.some((id) => !cursos.some((c) => c.id === id))) throw invalido("dado-invalido", "Escolha um curso da lista.", { campo: "needs" });
}
