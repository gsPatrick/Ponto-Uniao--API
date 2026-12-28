/** 28/12/2026. Quem só olhava a lista não via a vaga acabar nem a missão nova chegar: o recado ia só para quem estava dentro e para a loja. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { pararEventos } from "../../src/features/eventos/eventos.service.js";
import { mudou } from "../../src/features/avisos/avisar.service.js";
import { descer, limpar, novaEmpresa, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(async () => { await pararEventos(); await descer(); }); beforeEach(limpar);
const ate = async (certo, ms = 5000) => { for (const fim = Date.now() + ms; !certo();) { assert(Date.now() < fim, "demorou"); await new Promise((r) => setTimeout(r, 20)); } };
const vagas = (t) => t.eventos.filter(([e]) => e === "vagas").map(([, d]) => d.missoes);

test("a vaga ocupada chega a quem só olha, com o número pronto e sem dizer quem", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo(), b = await novoAutonomo(), m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 30, vagas: 2 });
  const olha = await b.n.ouvir("/v1/eventos"), dona = await loja.n.ouvir("/v1/eventos"); await ate(() => olha.eventos.length && dona.eventos.length);
  assert.equal((await a.n.post(`/v1/missoes/${m.id}/reserva`)).status, 201); await ate(() => vagas(olha).length);
  assert.deepEqual(vagas(olha), [{ [m.id]: [1, 2] }]); assert(!olha.eventos.some(([e]) => e === "mudou"), "quem só olha não precisa buscar nada");
  assert(!JSON.stringify(olha.eventos).includes(a.conta.id)); assert.equal(vagas(dona).length, 0);
  assert((await a.n.delete(`/v1/missoes/${m.id}/reserva`)).status < 300); await ate(() => vagas(olha).length === 2); assert.deepEqual(vagas(olha)[1], { [m.id]: [0, 2] });
  olha.fechar(); dona.fechar();
});
test("missão nova: todas as telas são chamadas, aos poucos, e duas publicações juntas não dobram a conta", async () => {
  const loja = await novaEmpresa(), telas = []; for (let i = 0; i < 6; i++) telas.push(await (await novoAutonomo()).n.ouvir("/v1/eventos")); await ate(() => telas.every((t) => t.eventos.length));
  const chamadas = () => telas.map((t) => t.eventos.filter(([e]) => e === "mudou").length), soma = () => chamadas().reduce((x, y) => x + y, 0);
  for (let i = 0; i < 3; i++) await mudou({ empresa: loja.empresa.id, novas: true });
  await ate(() => soma() > 0); assert(soma() < 6, "todas de uma vez derrubariam a API");
  await ate(() => chamadas().every((n) => n === 2), 8000); await new Promise((r) => setTimeout(r, 500)); assert.equal(soma(), 12);
  telas.forEach((t) => t.fechar());
});
