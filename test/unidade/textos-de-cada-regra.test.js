/** A lista de chaves de cada regra é a que as frases usam de verdade: frase nova sem entrar na lista deixaria um texto velho passar calado. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { frasesDe } from "../../src/config/conteudo/regras-em-texto.js";
import { REGRAS_PADRAO } from "../../src/config/regras.js";
import { LIMITES } from "../../src/features/equipe-apoio/equipe-regras.constants.js";
import { CHAVES } from "../../src/features/regras/regras-textos.service.js";

const doPainel = (regra, v) => LIMITES[regra]?.opcoes?.find((o) => o !== v) ?? (regra === "NOTAS_MINIMAS" ? [0] : outro(v));
const outro = (v) => (typeof v === "boolean" ? !v : typeof v === "number" ? v + 1 : v === "unidade" ? "empresa" : [...v, 30]);
test("mudar cada regra muda exatamente as frases anotadas nela", () => {
  const antes = frasesDe(REGRAS_PADRAO, "empresa");
  for (const [regra, valor] of Object.entries(REGRAS_PADRAO)) {
    const depois = frasesDe({ ...REGRAS_PADRAO, [regra]: doPainel(regra, valor) }, "empresa");
    assert.deepEqual(Object.keys(antes).filter((k) => antes[k] !== depois[k]).toSorted(), (CHAVES[regra] ?? []).toSorted(), regra);
  }
});
