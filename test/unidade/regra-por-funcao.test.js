/** Quem lê direto a regra geral esquece a exceção da função. Aqui, a leitura direta é recusada em todo o código. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { daFuncao, origemDaFuncao, POR_FUNCAO, regrasDe } from "../../src/config/regras-versoes.js";
import { REGRAS_PADRAO } from "../../src/config/regras.js";
import { CATALOGO } from "../../src/features/regras/regras.constants.js";
import { regraSql } from "../../src/utils/regra-sql.js";

const SRC = new URL("../../src/", import.meta.url), NOMES = POR_FUNCAO.join("|");
/** Quem fala da regra geral em si: a lista, os textos e o conteúdo público. */
const DA_GERAL = [/^config\//, /^features\/regras\//, /^features\/equipe-apoio\/equipe-regras/];
const semComentario = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
/** Três jeitos de esquecer a função: importar a de agora, ler da versão sem dizer a função e ler de `regrasAgora` sem passar por `daFuncao`. */
function errosEm(texto) {
  const t = semComentario(texto), erros = [];
  for (const [, nomes] of t.matchAll(/import \{([^}]*)\} from "[^"]*config\/regras\.js"/g)) if (new RegExp(`\\b(${NOMES})\\b`).test(nomes)) erros.push("importa a regra de agora");
  if (new RegExp(`\\bregra\\.(${NOMES})\\b`).test(t)) erros.push("importa a regra de agora");
  for (const l of t.split("\n")) if (new RegExp(`\\b(${NOMES})\\b`).test(l) && /regrasDe\([^,()]*(\([^)]*\))?[^,()]*\)/.test(l)) erros.push(`versão sem função: ${l.trim().slice(0, 90)}`);
  if (!/daFuncao\(/.test(t) && new RegExp(`\\bvalores\\.(${NOMES})\\b|\\b(${NOMES})\\b[^}\\n]*\\} = (\\w+\\.)?(valores|\\(?await regrasAgora)`).test(t)) erros.push("lê de regrasAgora sem daFuncao");
  return erros;
}
test("nenhum arquivo lê direto uma regra que a função pode ter diferente", () => {
  const maus = readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith(".js") && !DA_GERAL.some((r) => r.test(f))).flatMap((f) => errosEm(readFileSync(new URL(f, SRC), "utf8")).map((e) => `${f}: ${e}`));
  assert.deepEqual(maus, []);
});
test("a conferência acha os três jeitos de esquecer, e aceita o certo", () => {
  assert.equal(errosEm('import { HORAS_MAX } from "../../config/regras.js";').length, 1);
  assert.equal(errosEm("const { CANCELA_ATE_H } = regrasDe(p.regraVersao);").length, 1);
  assert.equal(errosEm("const { valores } = await regrasAgora();\nif (h > valores.HORAS_MAX) throw 1;").length, 1);
  assert.equal(errosEm("const { HORAS_MAX, RECARGA_MIN } = valores;").length, 1);
  assert.deepEqual(errosEm("const { CANCELA_ATE_H } = regrasDe(p.regraVersao, m.funcao);"), []);
});
test("a exceção vence, a ausente usa a geral, e chave de fora é ignorada", () => {
  const geral = { ...REGRAS_PADRAO, FUNCOES: [{ id: "a", regras: { HORAS_MAX: 10, RECARGA_MIN: 1, VAGAS_MAX: null } }, { id: "b" }] };
  assert.deepEqual([daFuncao(geral, "a").HORAS_MAX, daFuncao(geral, "a").RECARGA_MIN, daFuncao(geral, "a").VAGAS_MAX, daFuncao(geral, "b").HORAS_MAX, daFuncao(geral, "x").HORAS_MAX], [10, 50, 20, 8, 8]);
  assert.deepEqual(origemDaFuncao(geral, "a").HORAS_MAX, { valor: 10, de: "funcao", geral: 8 });
});
test("missão sem função e SQL sem a coluna da função param com erro, em vez de usar a geral", () => {
  assert.throws(() => regrasDe(1, undefined), /sem função/);
  assert.throws(() => regraSql("TOLERANCIA_MIN", "m.regra_versao"), /exceção por função/);
  assert.throws(() => regraSql("FATURA_BLOQUEIA_DIAS", "f.regra_versao", "m.funcao"), /não tem exceção/);
});
test("toda regra por função existe e está no catálogo", () => { for (const r of POR_FUNCAO) assert.ok(r in REGRAS_PADRAO && r in CATALOGO, r); });
