/** O prazo dos pedidos sobre os dados e o tamanho do relato de acidente são do painel. O pedido fica com o prazo do dia em que foi feito. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";
import { agora } from "../../../src/utils/relogio.js";
import { descer, limpar, navegador, novaEquipe, novoAutonomo, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const trocar = (n, novo) => trocarConteudo(n, "limites", (v) => ({ ...v, ...novo }));
test("prazo da LGPD: o novo pedido usa o de agora, o antigo não muda, e o painel não passa do teto da lei", async () => {
  const { n } = await novaEquipe(), p = await novoAutonomo(), pedir = async (tipo) => (await p.n.post("/v1/lgpd/pedidos", { tipo })).corpo;
  const antigo = await pedir("acesso"); assert.equal(antigo.prazo, somarDias(antigo.data, 15));
  const alto = await trocar(n, { prazoDosDados: 16 }); assert.deepEqual([alto.status, alto.corpo.campo], [400, "prazoDosDados"]); assert.equal((await trocar(n, { prazoDosDados: 0 })).status, 400);
  assert.equal((await trocar(n, { prazoDosDados: 5 })).status, 200); assert.equal((await navegador().get("/v1/config")).corpo.limites.prazoDosDados, 5);
  const novo = await pedir("apagar"); assert.equal(novo.prazo, somarDias(novo.data, 5));
  const lista = (await p.n.get("/v1/lgpd/pedidos")).corpo.itens; assert.equal(lista.find((x) => x.id === antigo.id).prazo, antigo.prazo);
});
test("relato de acidente: o tamanho é o do painel, e o relato já feito não é cortado", async () => {
  const { n } = await novaEquipe(), p = await novoAutonomo(), contar = (letras) => p.n.post("/v1/seguro/pedidos", { lugar: "loja", dia: diaEm(agora()), texto: "a".repeat(letras) });
  const cheio = await contar(500); assert.equal(cheio.status, 201, JSON.stringify(cheio.corpo)); assert.equal((await contar(501)).corpo.campo, "texto");
  assert.equal((await trocar(n, { relatoDeAcidente: 60 })).status, 200); assert.equal((await contar(61)).status, 400); assert.equal((await contar(60)).status, 201);
  assert.ok((await p.n.get("/v1/seguro")).corpo.pedidos.some((x) => x.dados.texto.length === 500));
  assert.equal((await trocar(n, { relatoDeAcidente: 700 })).status, 200); assert.equal((await contar(700)).status, 201);
});
