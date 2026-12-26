/** O painel do front e a API recusam os mesmos valores, com as mesmas palavras. Lê o arquivo do front, sem copiar. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { REGRAS_PADRAO } from "../../src/config/regras.js";
import { LIMITES, REGRAS } from "../../src/features/equipe-apoio/equipe-regras.constants.js";
import { CATALOGO } from "../../src/features/regras/regras.constants.js";

const FRONT = new URL("../../../Ponto-Uniao--FRONT/lib/ruleList.js", import.meta.url), semFront = !existsSync(FRONT) && "o front não está ao lado da API";
const front = () => import(`data:text/javascript,${encodeURIComponent(readFileSync(FRONT, "utf8"))}`);
const naApi = (regra, valor) => REGRAS.safeParse({ [regra]: valor }).error?.issues[0].message ?? "";
/** Regra que a API já tem e a tela de Regras do admin ainda vai mostrar. Tire daqui quando ela entrar em lib/ruleList.js. */
const FALTA_NA_TELA = [...Object.keys(LIMITES).filter((r) => CATALOGO[r].grupo === "prazos")];
const TAXAS = [["TAXA_MISSAO_PCT", "COMPANY_FEE", 50], ["TAXA_ANTECIPACAO_PCT", "ADVANCE_FEE", 20]];

/** Com três casas, o código e o banco podem arredondar o centavo para lados diferentes. 25/12/2026. */
test("taxas aceitam até duas casas, e a recusa tem o mesmo texto nos dois lados", { skip: semFront }, async () => {
  const { ruleError } = await front();
  for (const [api, tela, max] of TAXAS) {
    for (const v of [1.85, 12.35, 0.07, 8.29]) assert.deepEqual([naApi(api, v), ruleError(tela, v)], ["", ""], `${api} ${v}`);
    for (let c = 0; c <= max * 100; c++) assert.equal(naApi(api, c / 100) + ruleError(tela, c / 100), "", `${api} ${c / 100}`);
    for (const v of [1.855, 0.001, 12.349, 1.85000001]) assert.deepEqual([naApi(api, v), ruleError(tela, v)], Array(2).fill("Use até duas casas depois da vírgula."), `${api} ${v}`);
  }
});
test("cada regra tem o mesmo nome, explicação, limites e valor inicial permitido nos dois lados", { skip: semFront }, async () => {
  const { RULE_LIST } = await front();
  assert.deepEqual(RULE_LIST.map((r) => r.api).filter((r) => !FALTA_NA_TELA.includes(r)).toSorted(), Object.keys(LIMITES).filter((r) => !FALTA_NA_TELA.includes(r)).toSorted());
  for (const r of RULE_LIST) {
    const l = LIMITES[r.api], c = CATALOGO[r.api];
    assert.deepEqual([r.name, r.group, r.scope, r.seen, Boolean(r.ask)], [c.nome, c.grupo, c.vale, c.publico, c.definir], r.api);
    assert.deepEqual([r.min, r.max, r.step, r.off, r.list, r.keep, r.options?.map(([v]) => v)], [l.min, l.max, l.passo, l.desliga, l.lista && l.itens, l.mantem, l.opcoes ?? r.options?.map((_, i) => l.min + i)], r.api); // o dia da semana é número na API e nome na tela
    assert.equal(naApi(r.api, REGRAS_PADRAO[r.api]), "", r.api);
  }
});
