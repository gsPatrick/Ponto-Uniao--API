/** Quem recebe só escolhe entre os canais que a equipe deixou, e os avisos de segurança, dinheiro e dados pessoais ficam sempre no sino. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { avisar } from "../../../src/features/avisos/avisar.service.js";
import { agora } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const sino = async (n) => { const r = await n.get("/v1/avisos"); assert.equal(r.status, 200, JSON.stringify(r.corpo)); const novos = (await n.get("/v1/avisos/novos")).corpo.novos; assert.equal(novos, r.corpo.novos); return r.corpo.itens.map((i) => i.title); };
const config = async () => (await navegador().get("/v1/config")).corpo;

test("sino desligado, e todas as escolhas também: os obrigatórios continuam, e o resto some", async () => {
  const a = await novoAutonomo(), e = await novaEmpresa(), v = { empresa: e.empresa, unidade: e.unidades[0] };
  await avisar({ conta: a.conta.id, modelo: "chave-pix" }); await avisar({ conta: a.conta.id, modelo: "suspensao-terminou" });
  await novaMissao({ ...v, emHoras: -30, pessoas: [[a.conta, "finalizada", { horasOkEm: agora(), valorCentavos: 8000 }]] });
  await novaMissao({ ...v, emHoras: 1, pessoas: [[a.conta, "reservada"]] });
  const antes = await sino(a.n); for (const t of ["Suas reservas foram liberadas", "Confirme sua presença"]) assert.ok(antes.includes(t), antes.join());
  await a.conta.update({ preferencias: { canalApp: false, lembrete: false, pagamentos: false, perto: false } });
  assert.deepEqual((await sino(a.n)).sort(), ["A loja confirmou suas horas", "Sua chave Pix mudou"]);
  await e.gestor.reload(); await M.Conta.update({ preferencias: { canalApp: false, vagas: false, chegadas: false, horas: false, faturas: false } }, { where: { id: e.gestor.contaId } });
  await M.Participacao.update({ horasOkEm: null }, { where: { situacao: "finalizada" } }); assert.deepEqual(await sino(e.n), ["Confirme as horas de 1 pessoa"]);
});
test("a configuração diz os canais de cada escolha, sem nenhum texto; desligar todos os da escolha tira ela", async () => {
  const { n } = await novaEquipe(), antes = (await config()).avisos;
  assert.deepEqual([antes.autonomo.canais, antes.autonomo.escolhas.perto], [["sino", "celular", "email"], { canais: ["sino", "celular", "email"], obrigatorio: false }]); assert.ok(antes.autonomo.escolhas.pagamentos.obrigatorio && !("titulo" in antes));
  const desligar = (...ids) => (v) => Object.fromEntries(Object.entries(v).map(([id, x]) => [id, ids.includes(id) ? { ...x, ...Object.fromEntries(["sino", "celular", "email"].filter((c) => c in x).map((c) => [c, false])) } : x]));
  assert.equal((await trocarConteudo(n, "avisos", desligar("perto"))).status, 200); assert.deepEqual((await config()).avisos.autonomo.escolhas.perto.canais, []);
});
