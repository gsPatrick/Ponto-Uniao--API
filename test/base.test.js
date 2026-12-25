import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { after, before, beforeEach, test } from "node:test";
import { randomUUID } from "node:crypto";
import { cifrarTexto } from "../src/utils/cripto.js";
import { agora } from "../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, novoGestor, subir } from "./apoio.js";

before(subir); beforeEach(limpar); after(descer);
/** MEDIR=1 mostra quanto custa cada consulta. */
async function medir(nome, quem) {
  const antes = M.sequelize.options.logging, vistos = [];
  Object.assign(M.sequelize.options, { benchmark: true, logging: (sql, ms) => vistos.push([ms, sql.replace(/\s+/g, " ").slice(0, 170)]) });
  const t = performance.now(); await quem.get(`/v1/${nome === "empresa" ? "empresa" : "autonomo"}/base`);
  console.log(nome, Math.round(performance.now() - t), "ms,", vistos.length, "consultas"); vistos.sort((a, b) => b[0] - a[0]).slice(0, 7).forEach((v) => console.log("  ", ...v));
  Object.assign(M.sequelize.options, { benchmark: false, logging: antes });
}
const VAZIAS = ["missions", "paid", "advances", "holds", "cancels", "events"];

test("autônomo novo: tudo vem, nada quebra, e sem mudança a resposta é 304", async () => {
  const { n, autonomo } = await novoAutonomo();
  const r = await n.get("/v1/autonomo/base");
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(VAZIAS.map((k) => r.corpo[k]), VAZIAS.map(() => []));
  assert.deepEqual([r.corpo.pause, r.corpo.worker], [null, { name: autonomo.nome, rating: 0, done: 0, trainings: [] }]);
  assert.match(r.corpo.agora, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d-03:00$/);
  assert.ok(Math.abs(Date.parse(r.corpo.agora) - Date.now()) < 5000);
  const etag = r.cabecalhos.get("etag");
  assert.equal((await n.get("/v1/autonomo/base", { "if-none-match": etag })).status, 304);
  await n.patch("/v1/conta/preferencias", { meta: 450 });
  const depois = await n.get("/v1/autonomo/base", { "if-none-match": etag });
  assert.deepEqual([depois.status, depois.corpo.settings.meta], [200, 450]);
});
test("autônomo: a missão dele, a vaga aberta e os totais; código e gente da loja não vazam", async () => {
  const { n, conta } = await novoAutonomo(), outra = await novoAutonomo({ nome: "Outra Pessoa Secreta" });
  const { empresa, unidades: [unidade] } = await novaEmpresa();
  const minha = await novaMissao({ empresa, unidade, pessoas: [[conta, "reservada"], [outra.conta, "reservada"]] });
  const aberta = await novaMissao({ empresa, unidade, emHoras: 50, codigo: "987654" });
  const { corpo } = await n.get("/v1/autonomo/base");
  assert.deepEqual(corpo.missions.map((m) => m.id).sort(), [minha.id, aberta.id].sort());
  const texto = JSON.stringify(corpo);
  for (const s of ["123456", "987654", "Secreta", outra.conta.id, "52998224725"]) assert.ok(!texto.includes(s), s);
});
test("falta justificada não é lugar perdido nem cancelamento", async () => {
  const { n, conta } = await novoAutonomo(), { empresa, unidades: [unidade] } = await novaEmpresa();
  const justa = await novaMissao({ empresa, unidade, emHoras: -1, pessoas: [[conta, "perdeu", { antes: "falta" }]] });
  const perdida = await novaMissao({ empresa, unidade, emHoras: 1, vagas: 1, pessoas: [[conta, "perdeu"]] });
  const { corpo } = await n.get("/v1/autonomo/base");
  assert.deepEqual([corpo.missions.some((m) => m.id === justa.id), corpo.missions.find((m) => m.id === perdida.id).lost, corpo.cancels], [false, ["voce"], []]);
});
test("empresa: cada papel recebe só a parte dele, e a conta desativada ainda abre", async () => {
  const { n, empresa, unidades: [centro, vila] } = await novaEmpresa({ unidades: ["Centro", "Vila"] });
  const { conta } = await novoAutonomo();
  await novaMissao({ empresa, unidade: centro, pessoas: [[conta, "reservada"]] });
  const naVila = await novaMissao({ empresa, unidade: vila });
  const dono = (await n.get("/v1/empresa/base")).corpo;
  assert.deepEqual([dono.missions.length, dono.company.units.length, dono.company.managers.length, dono.numeros.seats, dono.numeros.taken], [2, 2, 1, 4, 1]);
  assert.equal(dono.numeros.gastoPorMes.length, 12);
  assert.ok(dono.settings.quem && dono.settings.cnpj);
  const gerente = (await (await novoGestor(empresa, "gerente", vila.id)).n.get("/v1/empresa/base")).corpo;
  assert.deepEqual([gerente.missions.map((m) => m.id), gerente.company.units.map((u) => u.nome), gerente.numeros.gastoMes, gerente.company.invoices, gerente.settings.contestadas], [[naVila.id], ["Vila"], null, [], []]);
  const financeiro = (await (await novoGestor(empresa, "financeiro")).n.get("/v1/empresa/base")).corpo;
  assert.ok(financeiro.numeros.gastoMes && financeiro.missions.every((m) => !m.code));
  await empresa.update({ situacao: "desativada", motivo: "Documento vencido" });
  const parada = await n.get("/v1/empresa/base");
  assert.deepEqual([parada.status, parada.corpo.settings.conta, parada.corpo.settings.contaMotivo, parada.corpo.missions], [200, "desativada", "Documento vencido", []]);
});
test("quem é de uma área não abre a outra", async () => {
  const { n } = await novoAutonomo(), e = await novaEmpresa();
  assert.deepEqual([(await n.get("/v1/empresa/base")).status, (await e.n.get("/v1/autonomo/base")).status], [401, 401]);
});
test("volume extremo: 600 missões, 40 unidades, 30 gestores e 1.200 reservas", async () => {
  const { n, empresa, unidades } = await novaEmpresa({ unidades: Array.from({ length: 40 }, (_, i) => `Unidade ${i}`) });
  const pessoas = []; for (let i = 0; i < 20; i++) pessoas.push(await novoAutonomo());
  for (let i = 0; i < 29; i++) await novoGestor(empresa, "gerente", unidades[i].id);
  const H = 36e5, codigoCifrado = cifrarTexto("123456");
  const missoes = Array.from({ length: 600 }, (_, i) => { // de 40 dias atrás a 20 dias à frente
    const inicioEm = new Date(agora().getTime() + (i - 400) * 2.4 * H);
    return { id: randomUUID(), empresaId: empresa.id, unidadeId: unidades[i % 40].id, funcao: "caixa", dia: inicioEm.toISOString().slice(0, 10), inicioMin: 600, duracaoMin: 240, inicioEm, fimEm: new Date(inicioEm.getTime() + 4 * H), fuso: "America/Sao_Paulo", vagas: 4, valorHoraCentavos: 2000, adicional: 0, notas: "Procure a Sônia na entrada.", endereco: "Rua Exemplo, 100", oferece: [], codigoCifrado, lote: randomUUID(), publicadaPorNome: "Gestor", pagaAntes: false };
  });
  await M.Missao.bulkCreate(missoes);
  await M.Participacao.bulkCreate(missoes.flatMap((m, i) => [0, 1].map((k) => ({ missaoId: m.id, contaId: pessoas[(i + k * 7) % 20].conta.id, ...(m.fimEm < agora() ? { situacao: "finalizada", horasOkEm: agora(), valorCentavos: 8000, notaPessoa: 5 } : { situacao: "reservada" }) }))));
  for (const [nome, quem, rota] of [["empresa", n, "/v1/empresa/base"], ["autônomo", pessoas[0].n, "/v1/autonomo/base"]]) {
    await quem.get(rota);
    const tempos = []; let r;
    for (let i = 0; i < 5; i++) { const t = performance.now(); r = await quem.get(rota); tempos.push(performance.now() - t); }
    const mediana = tempos.sort((a, b) => a - b)[2], kb = gzipSync(JSON.stringify(r.corpo)).length / 1024;
    console.log(`${nome}: ${Math.round(mediana)} ms, ${Math.round(kb)} KB comprimidos, ${r.corpo.missions.length} missões`);
    if (process.env.MEDIR) await medir(nome, quem);
    assert.equal(r.status, 200);
    assert.ok(mediana < 1000 && kb < 120, `${nome}: ${mediana} ms, ${kb} KB`);
  }
});
