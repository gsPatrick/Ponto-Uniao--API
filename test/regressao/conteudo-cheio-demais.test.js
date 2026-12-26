/** 26/12/2026: lista cheia demais em Sistema (31 dúvidas, 13 cuidados em um curso) era recusada com "Confira os dados e tente de novo.", sem dizer o limite: a frase pronta do Zod é em inglês e era escondida. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { POR_CHAVE } from "../../src/features/equipe-apoio/equipe-apoio.constants.js";

const recusa = (chave, valor) => POR_CHAVE[chave].safeParse(valor).error.issues.map((i) => i.message), muitos = (n, f) => Array.from({ length: n }, (_, i) => f(i));
test("lista cheia ou vazia demais diz o limite, em português", () => {
  const duvida = () => ({ q: "Uma dúvida?", a: "Uma resposta." }), curso = (i, mais) => ({ id: `c${i}`, name: `Curso ${i}`, minutes: 3, points: ["Confira o troco."], ...mais });
  assert.deepEqual(recusa("duvidas", { trabalhar: muitos(31, duvida), empresa: [] }), ["Use até 30 itens.", "Deixe pelo menos uma dúvida ligada."]);
  assert.ok(recusa("cursos", muitos(61, (i) => curso(i))).includes("Use até 60 itens.")); assert.ok(recusa("dicas", muitos(101, (i) => ({ id: `d${i}`, about: "chegada", title: "Oi", text: "Oi" }))).includes("Use até 100 itens."));
  assert.deepEqual(recusa("cursos", [curso(1, { minutes: 121, points: muitos(13, () => "Um cuidado.") })]).slice(0, 2), ["Use de 1 a 120 minutos.", "Use até 12 itens."]);
  const seguro = { valendo: false, aviso: "", cobre: ["Um."], naoCobre: ["Um."], passos: ["Um."], passoEmpresa: "Um.", dados: [["Seguradora", "Uma"]], nota: "", imagem: "" }; assert.ok(POR_CHAVE.seguro.safeParse(seguro).success);
  assert.deepEqual(recusa("seguro", { ...seguro, cobre: [], dados: muitos(9, () => ["a", "b"]) }), ["Deixe pelo menos uma linha em cada parte.", "Use até 8 itens."]);
});
// 26/12/2026: voltar uma mudança com um motivo de 300 letras seria recusado: a tela põe "Voltou ao que era antes. " na frente, e a API parava em 300.
test("o motivo mais longo da tela passa, também ao voltar uma mudança", async () => {
  const regras = await import("../../src/features/regras/regras.schema.js"), conteudos = await import("../../src/features/conteudo/conteudos.schema.js"), motivo = `Voltou ao que era antes. ${"a".repeat(300)}`;
  assert.ok(regras.publicar.body.safeParse({ base: 1, valores: { TOLERANCIA_MIN: 5 }, motivo }).success); assert.ok(conteudos.trocar.body.safeParse({ base: 1, valor: {}, motivo }).success);
});
