/** 27/12/2026: a tela de Pix feitos lê por partes. A ordem é a do pagamento, sem repetir nem pular linha, e a soma é do filtro inteiro. */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
test("recentes: o último pago primeiro, parte por parte, com o total de antecipações", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), base = +agora() - 864e5, U = "/v1/equipe/dinheiro/repasses?situacao=pago&ordem=recentes";
  for (let i = 0; i < 7; i++) await M.Repasse.create({ contaId: a.conta.id, tipo: i < 2 ? "antecipado" : "semanal", dia: diaEm(new Date(+agora() - i * 7 * 864e5)), centavos: 1000 + i, taxaCentavos: 0, situacao: "pago", motivo: "", chaveMascarada: "•••4725", idExterno: `pix-${randomUUID()}-1`, pagoEm: new Date(base + ((i * 3) % 7) * 6e4) });
  const lidos = []; let cursor = 0, r;
  do { r = await n.get(`${U}&limite=3&cursor=${cursor}`); assert.equal(r.status, 200); lidos.push(...r.corpo.itens); assert.deepEqual([r.corpo.total, r.corpo.soma, r.corpo.pessoas, r.corpo.antecipados], [7, 70.21, 1, 2]); cursor = r.corpo.proximo; } while (cursor);
  assert.equal(new Set(lidos.map((x) => x.id)).size, 7); const em = lidos.map((x) => +new Date(x.pagoEm)); assert.deepEqual(em, [...em].sort((x, y) => y - x));
  assert.equal((await n.get(`${U.replace("recentes", "outra")}`)).status, 400);
});
