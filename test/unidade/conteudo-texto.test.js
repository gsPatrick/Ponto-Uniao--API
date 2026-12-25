/** O que nenhum texto trocado pela equipe pode ter. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { campoDe, CAMPOS } from "../../src/config/conteudo/campos.js";
import { cnpjEscrito, contatoEscrito, telefoneEscrito } from "../../src/config/regras-texto/escrever.js";
import { diferencasDeConteudo as dif } from "../../src/utils/conteudo-diferencas.js";
import { limparTudo, taxaEscrita, temCodigo, temSegredo } from "../../src/utils/conteudo-texto.js";

test("a taxa da empresa escrita à mão é achada de qualquer jeito, também a de agora", () => {
  for (const t of ["A taxa é de 10%.", "A taxa é de 10 %", "São 10,0% por missão", "Cobramos dez por cento", "DEZ POR CENTO", "10 por cento do valor", "10 porcento", "Só 10\u00a0% por cima", "Antecipe quando quiser. A empresa paga 10%.", "10％"]) assert.ok(taxaEscrita(t, [10]), t);
  for (const t of ["A taxa é 13,37%", "são 13.37 %", "13,370%"]) assert.ok(taxaEscrita(t, [10, 13.37]), t);
  assert.ok(taxaEscrita("vinte e um por cento", [21])); assert.ok(taxaEscrita("três por cento", [3])); assert.ok(taxaEscrita("Antes, a taxa era 10%", [10, 13]), "a antiga continua proibida");
});
test("outras porcentagens passam: adicional, antecipação e números que só contêm o da taxa", () => {
  for (const t of ["Adicional de 10% no domingo", "A empresa pode oferecer adicional de 10%.", "Antecipar custa 10%.", "95% de presença", "110%", "2,10%", "10,5%", "10 missões", "210 %", "Você vê a taxa antes de publicar.", "às 10h", "{antecipar}"]) assert.equal(taxaEscrita(t, [10]), "", t);
  assert.equal(taxaEscrita("vinte e dois por cento", [2]), ""); assert.equal(taxaEscrita("Antecipar tem taxa de 2%.", [10, 2]), "");
  assert.ok(taxaEscrita("Adicional de 10%, e a taxa da empresa é 10%", [10]));
});
test("código, letra invisível e segredo", () => {
  for (const t of ["<b>oi</b>", "<img src=x onerror=1", "</p>", "<!-- x", "JavaScript : alert(1)", "data:text/html,x"]) assert.ok(temCodigo(t), t);
  for (const t of ["menos de < 5 minutos", "a > b", "Fale com a loja: já!", "2 < 3"]) assert.equal(temCodigo(t), false, t);
  assert.deepEqual(limparTudo({ a: [" oi\u200b\u202e \r\nlá\u0000 "], b: 1, c: null }), { a: ["oi \nlá"], b: 1, c: null });
  for (const t of ["Caíram R$ 80", "código 123456", "CPF 529.982.247-25"]) assert.ok(temSegredo(t), t); assert.equal(temSegredo("Missão perto de você"), false);
});
test("diferenças: por campo, por id, item novo, item que saiu e troca de ordem", () => {
  assert.deepEqual(dif({ a: 1, b: 2 }, { b: 2, a: 1 }), []); assert.deepEqual(dif({ a: "x" }, { a: "y" }), [{ campo: "a", antes: "x", depois: "y" }]);
  const [um, dois, tres] = ["1", "2", "3"].map((id) => ({ id, t: id }));
  assert.deepEqual(dif([um, dois], [tres, um, { ...dois, t: "novo" }]).toSorted((x, y) => x.campo.localeCompare(y.campo)), [{ campo: "2.t", antes: "2", depois: "novo" }, { campo: "3", antes: null, depois: tres }]);
  assert.deepEqual(dif([um, dois], [um]), [{ campo: "2", antes: dois, depois: null }]); assert.equal(dif([um, dois], [dois, um])[0].campo, "ordem"); assert.ok(dif([], [um]).length);
});
test("contatos em palavras: só o que foi preenchido", () => {
  assert.equal(contatoEscrito({ whatsapp: "", telefone: "", email: "", horario: "de segunda a sexta" }), "");
  assert.equal(contatoEscrito({ whatsapp: "5511987654321", email: "ajuda@pontouniao.com.br", horario: "das 9h às 18h" }), "pelo WhatsApp (11) 98765-4321 ou pelo e-mail ajuda@pontouniao.com.br, das 9h às 18h");
  assert.deepEqual([telefoneEscrito("1133334444"), telefoneEscrito("08001234567"), telefoneEscrito("5533334444"), cnpjEscrito("12ABC34501DE35"), cnpjEscrito("")], ["(11) 3333-4444", "0800 123 4567", "(55) 3333-4444", "12.ABC.345/01DE-35", ""]);
});
test("cada campo tem lugar, e o caminho acha o campo dele", () => {
  for (const [chave, campos] of Object.entries(CAMPOS)) for (const c of campos) { assert.ok(c.onde.length, `${chave}.${c.campo} sem lugar`); assert.equal(campoDe(chave, c.campo.replaceAll("*", "0")).campo, c.campo, `${chave}.${c.campo}`); }
  assert.equal(campoDe("legal", "textos.termos.sections.3.body.2.1").campo, "textos.*.sections.*.body.*"); assert.equal(campoDe("duvidas", "outro.0.a"), undefined);
});
