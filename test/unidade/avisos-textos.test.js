/** O catálogo dos avisos: o que cabe em cada um, o que é obrigatório e o que acontece com texto guardado que não serve. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AVISOS, EXEMPLO_DE, TEXTOS_AVISO } from "../../src/config/conteudo/avisos.js";
import { ligado, montarCom, semAcusacao } from "../../src/features/avisos/avisos-textos.service.js";
import { conferirTextos } from "../../src/features/conteudo/conteudos-conferir.service.js";

const lista = Object.entries(AVISOS), trocar = (id, novos) => ({ ...TEXTOS_AVISO, [id]: { ...TEXTOS_AVISO[id], ...novos } });

test("os textos iniciais passam nas conferências de salvar, e cada {dado} deles existe", () => {
  conferirTextos("avisos", TEXTOS_AVISO);
  for (const [id, a] of lista) {
    assert.ok(a.chaves.every((k) => EXEMPLO_DE[k] !== undefined), `${id}: falta exemplo`); assert.ok(a.pede.every((k) => a.chaves.includes(k)), id);
    for (const t of Object.values(montarCom(id, EXEMPLO_DE, TEXTOS_AVISO))) assert.doesNotMatch(t, /[{}]|undefined|\.\./, id);
  }
  const fonte = readFileSync(new URL("../../src/config/conteudo/avisos.js", import.meta.url), "utf8"), ids = [...fonte.matchAll(/^ {2}"?([a-z-]+)"?: \["/gm)].map((x) => x[1]);
  assert.equal(new Set(ids).size, ids.length, "dois avisos com o mesmo nome"); assert.deepEqual(ids.toSorted(), Object.keys(AVISOS).toSorted());
});
test("a loja só pode receber estes dados: nada de verificação, de outra missão ou da conta da pessoa", () => {
  const PODE = ["missao", "pessoa", "pessoas", "saidas", "minutos", "unidade", "motivo", "explicacao", "valor", "limite", "mes", "data"]; // data: o prazo de um documento pedido
  for (const [id, a] of lista.filter(([, x]) => ["empresa", "todos"].includes(x.area))) assert.deepEqual(a.chaves.filter((k) => !PODE.includes(k)), [], id);
  assert.deepEqual(AVISOS["lugar-livre"].chaves, ["missao"], "nem quem saiu, nem por quê");
  for (const [id, a] of lista.filter(([, x]) => x.chaves.includes("motivo") && x.area === "empresa")) assert.match(id, /^(falta-|horarios-revisados|negada-revisada|recarga-recusada-motivo|fatura-nao-confirmada)/, id);
});
test("dinheiro, segurança e dados pessoais não desligam, nem com o contrário gravado", () => {
  for (const id of ["pix", "antecipacao", "pix-voltou", "horas-confirmadas", "outro-horario", "valor-em-analise", "contestacao-aceita", "recarga-confirmada", "saldo-corrigido", "chave-pix", "chave-pix-equipe", "conta-desativada", "conta-em-verificacao", "empresa-em-verificacao", "lgpd-respondeu", "lgpd-encerrado", "conta-exclusao-segue"]) {
    assert.ok(AVISOS[id].fixo, id); for (const canal of AVISOS[id].canais) { assert.ok(!(canal in TEXTOS_AVISO[id])); assert.equal(ligado(id, trocar(id, { [canal]: false }), canal), true, id); }
  }
  assert.equal(ligado("perto", trocar("perto", { email: false }), "email"), false); assert.equal(ligado("perto", TEXTOS_AVISO, "email"), true);
});
test("texto guardado que não serve mais sai com o inicial, e nunca com a chave à vista", () => {
  for (const novos of [{ texto: "{nada}" }, { texto: "" }, { texto: 3 }, { texto: "Sem a data." }, { texto: "{ate} {ate" }]) {
    const { texto } = montarCom("documento-falta", { ate: "28/12" }, trocar("documento-falta", novos));
    if (novos.texto === "{ate} {ate") assert.equal(texto, "28/12 {ate"); else assert.equal(texto, "Envie até 28/12, em Documentos e dados.", JSON.stringify(novos));
  }
  assert.equal(montarCom("documento-falta", { ate: "28/12" }, trocar("documento-falta", { texto: "Prazo: {ate}." })).texto, "Prazo: 28/12."); assert.equal(montarCom("abriu", { missao: "Caixa" }, undefined).titulo, "Abriu um lugar");
});
test("a frase que acusa sai do texto pronto; o resto fica", () => {
  assert.equal(semAcusacao("A conta está bloqueada. Motivo: suspeita de fraude. Fale com o suporte."), "A conta está bloqueada. Fale com o suporte."); assert.equal(semAcusacao("Tudo certo. Pode ir."), "Tudo certo. Pode ir.");
});
