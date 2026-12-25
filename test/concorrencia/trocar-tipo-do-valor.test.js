/** A equipe troca quem decide o valor enquanto a empresa publica. Nunca sai missão com valor de uma regra e versão de outra. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { regrasAgora, regrasDe } from "../../src/features/regras/regras.service.js";
import { lancar, saldoDe } from "../../src/features/saldo/saldo-lancar.service.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, subir, trocarRegras } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
test("trocar o tipo durante a publicação: cada missão bate com a versão gravada nela, e a outra resposta é regra-mudou", async () => {
  const e = await novaEmpresa({ modo: "saldo" }), [u] = e.unidades, saldo = 1e8;
  await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: saldo, texto: "Pix", chave: randomUUID() }, t));
  await trocarRegras({ VALOR_HORA_TIPO: "sugerido" });
  const { versao } = await regrasAgora(), corpo = { roleId: "caixa", unit: u.id, days: [somarDias(diaEm(agora()), 2)], start: 8, hours: 4, seats: 1, rate: 15, total: 66, ruleVersion: versao };
  const envia = () => e.n.post("/v1/empresa/missoes", corpo);
  const r = await Promise.all([envia(), envia(), envia(), trocarRegras({ VALOR_HORA_TIPO: "minimo" }), envia(), envia(), envia()]);
  const respostas = [...r.filter((x) => x?.status), await envia()];
  for (const x of respostas) assert.ok(x.status === 201 || (x.status === 409 && x.corpo.error === "regra-mudou" && x.corpo.pay.rate === 20), JSON.stringify(x.corpo));
  assert.equal(respostas.at(-1).status, 409);
  const missoes = await M.Missao.findAll(); assert.equal(missoes.length, respostas.filter((x) => x.status === 201).length);
  for (const m of missoes) assert.deepEqual([m.valorHoraCentavos, regrasDe(m.regraVersao, m.funcao).VALOR_HORA_TIPO], [1500, "sugerido"]);
  assert.equal(await saldoDe(u.id), saldo - missoes.length * 6600);
});
