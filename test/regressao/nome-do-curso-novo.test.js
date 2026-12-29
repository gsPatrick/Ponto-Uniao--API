/** Regressão: a missão que pedia um curso criado pela equipe mostrava o código dele ("curso-novo") no lugar do nome, porque os nomes vinham de uma lista fixa. */
import assert from "node:assert/strict";
import { test } from "node:test";
import TRAININGS, { aplicarCursos } from "../../src/config/conteudo/cursos.js";
import { nomeCurso } from "../../src/features/missoes/missoes.constants.js";

test("o nome do curso é o que a equipe deu", () => {
  aplicarCursos([...TRAININGS, { id: "curso-novo", name: "Balança e etiquetas" }]);
  assert.equal(nomeCurso("curso-novo"), "Balança e etiquetas"); aplicarCursos(TRAININGS);
});
