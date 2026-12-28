/** Erros da caixa de entrada provisória que já apareceram. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { previa } from "../../src/features/caixa/caixa.service.js";

// 28/12/2026: na lista, a prévia repetia o assunto ("Seu código para entrar Seu código para entrar A senha está certa").
test("a prévia da mensagem não repete o assunto", () => {
  assert.equal(previa({ assunto: "Seu código", texto: "Seu código\n\nA senha está certa." }), "A senha está certa.");
  assert.equal(previa({ assunto: "Seu código", texto: "Olá.  Tudo certo." }), "Olá. Tudo certo.");
});
