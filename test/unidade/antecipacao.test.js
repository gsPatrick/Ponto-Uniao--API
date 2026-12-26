/** A conta e o prazo da antecipação, sem banco. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { REGRAS_PADRAO } from "../../src/config/regras.js";
import { cotar, previstoPara } from "../../src/features/pagamentos/antecipacao-conta.service.js";
import { proximoRepasse } from "../../src/utils/calendario.js";
import { ehDiaUtil, somarUteis } from "../../src/utils/dia-util.js";
import { instante, momentoEm } from "../../src/utils/tempo.js";

test("taxa em porcentagem, uma vez sobre o total, em centavos", () => {
  const taxa = (pct, ...centavos) => cotar(centavos.map((c) => ({ centavos: c })), { ...REGRAS_PADRAO, TAXA_ANTECIPACAO_PCT: pct }, new Date()).taxa;
  assert.deepEqual([0, 1, 8000, 15225, 179973].map((c) => taxa(2, c)), [0, 0, 160, 305, 3599]);
  assert.equal(taxa(2, 20, 20, 20), 1, "somar as taxas de cada missão daria zero"); assert.equal(taxa(0, 8000), 0); assert.equal(taxa(1.85, 10000), 185); assert.equal(taxa(1.85, 8100), 150);
});

test("prazo: próximo dia útil às 22h, pulando fim de semana, Natal, Ano-Novo e Carnaval", () => {
  const de = (dia, h = 12) => momentoEm(previstoPara(instante(dia, h * 60), REGRAS_PADRAO));
  assert.equal(de("2026-12-23"), "2026-12-24T22:00"); assert.equal(de("2026-12-24"), "2026-12-28T22:00", "o exemplo do cliente");
  assert.equal(de("2026-12-31", 23), "2027-01-04T22:00"); assert.equal(de("2027-02-05"), "2027-02-10T22:00");
});

test("líquido mais taxa é sempre o que a pessoa escolheu, em qualquer valor e porcentagem", () => {
  for (const pct of [0, 0.01, 1.85, 2, 2.5, 33.33, 100]) for (let c = 0; c < 20000; c += 37) {
    const q = cotar([{ centavos: c }], { ...REGRAS_PADRAO, TAXA_ANTECIPACAO_PCT: pct }, new Date());
    assert(Number.isInteger(q.taxa) && q.taxa >= 0 && q.liquido >= 0); assert.equal(q.liquido + q.taxa, c); assert(Math.abs(q.taxa - (c * pct) / 100) <= 0.5 + 1e-6, `${c} a ${pct}%`);
  }
});

test("prazo: a hora e os dias úteis são os da regra recebida", () => {
  const em = (regras) => momentoEm(previstoPara(instante("2026-12-24", 720), { ...REGRAS_PADRAO, ...regras }));
  assert.deepEqual([em({ ANTECIPACAO_ATE_H: 18 }), em({ ANTECIPACAO_DIAS_UTEIS: 2 }), em({ ANTECIPACAO_DIAS_UTEIS: 3 })], ["2026-12-28T18:00", "2026-12-29T22:00", "2026-12-30T22:00"]);
});

test("dia útil: fim de semana, feriado fixo e os que andam com a Páscoa", () => {
  assert.deepEqual(["2027-02-08", "2027-02-09", "2027-02-10", "2027-03-26", "2027-05-27", "2026-12-25", "2026-12-26", "2026-12-28"].map(ehDiaUtil), [false, false, true, false, false, false, false, true]);
  assert.equal(somarUteis("2026-12-24", 3), "2026-12-30"); assert.equal(somarUteis("2026-12-31", 1), "2027-01-04");
});

test("dia do repasse: sempre depois de hoje, em qualquer dia da semana e virada de ano", () => {
  for (let dia = 0; dia < 7; dia++) for (let n = 1; n <= 31; n++) {
    const hoje = `2026-12-${String(n).padStart(2, "0")}`, r = proximoRepasse(hoje, dia, "manter"), falta = (Date.parse(r) - Date.parse(hoje)) / 864e5;
    assert.equal(new Date(`${r}T00:00:00Z`).getUTCDay(), dia); assert(falta >= 1 && falta <= 7);
  }
  assert.equal(proximoRepasse("2026-12-25", 5, "manter"), "2027-01-01", "na própria sexta, vai para a outra");
});
