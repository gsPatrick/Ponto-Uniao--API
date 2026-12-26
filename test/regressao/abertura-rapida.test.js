/**
 * 25/12/2026. A abertura do aplicativo montava modelos de até 200 missões com toda a gente delas, buscava vagas três vezes e lia as regras uma vez por missão.
 * Uma cópia da API atendia 30 pedidos por segundo, e a meta é 40. O que ela responde não pode mudar.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { paraGestor } from "../../src/features/empresa-missoes/agir.service.js";
import { verMissao } from "../../src/features/missoes/lista-autonomo.service.js";
import { buscarVagas, vagasDaAbertura } from "../../src/features/missoes/vagas-busca.service.js";
import { lerParaAutonomo, lerParaEmpresa } from "../../src/features/participacao/missao-ler.service.js";
import { COM_GENTE } from "../../src/features/participacao/participacao.service.js";
import { resumo } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { contarConsultas, descer, limpar, modelos, novaEmpresa, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";

const { Gestor, ListaPessoa, Missao, Participacao, sequelize } = modelos;
// 26/12/2026: pessoa foi de 39 para 41, porque as turmas presenciais entraram na abertura.
const LIMITE = { pessoa: 41, loja: 44 };
before(subir); after(descer); beforeEach(limpar);
const cena = async () => { const e = await novaEmpresa(); return { empresa: e.empresa, unidade: e.unidades[0], dono: e.n, a: await novoAutonomo(), b: await novoAutonomo({ email: "bia@exemplo.com", cpf: "111.444.777-35" }) }; };
const igual = (x, y) => assert.equal(JSON.stringify(x), JSON.stringify(y));

test("a leitura enxuta dá a mesma missão que os modelos inteiros, em todas as situações, para a pessoa e para a loja", async () => {
  const c = await cena(), eu = c.a.conta, outra = c.b.conta, em = (h) => new Date(+agora() + h * 36e5), casos = [
    [], [[outra, "reservada"]], [[outra, "confirmada"], [eu, "reservada"]], [[eu, "confirmada", { atrasoMin: 10 }], [outra, "saiu"]],
    [[eu, "presente", { entradaEm: em(-1), manual: true, extraMin: 60, extraEstado: "pedida" }]], [[eu, "finalizada", { entradaEm: em(-5), saidaEm: em(-1), valorCentavos: 8000, horasOkEm: em(0), notaPessoa: 5, notaPessoaTexto: "Boa", notaLoja: 4, notaLojaTexto: "Ok" }]],
    [[eu, "analise", { acerto: { stage: "loja", hours: 3, from: "08:00", to: "11:00" } }]], [[eu, "barrada", { negada: { stage: "loja", reason: "documento" } }]], [[eu, "falta", { faltaEm: em(-2) }]],
    [[eu, "perdeu", { antes: "reservada" }]], [[eu, "perdeu", { antes: "falta" }]], [[eu, "perdeu", { antes: "equipe" }], [outra, "confirmada"]], [[eu, "saiu"]],
  ], ids = [];
  for (const [i, pessoas] of casos.entries()) {
    if (i === 6) await trocarRegras({ TOLERANCIA_MIN: 25, SUSPENSAO_DIAS: [3, 5, 9] }); // metade em cada versão
    ids.push((await novaMissao({ ...c, emHoras: 20 + i, vagas: 3, pessoas, adicional: i, notas: "Leve avental", valorBaseCentavos: i % 2 ? 1800 : null, exige: { rating: i % 5 }, oferece: ["lanche"], ...(i % 2 && { latitude: -23.5, longitude: -46.6 }), ...(i === 3 && { canceladaEm: em(0) }) })).id);
  }
  await c.a.autonomo?.update({ latitude: -23.55, longitude: -46.63 });
  const autonomo = await modelos.Autonomo.findByPk(eu.id), gestor = await Gestor.findOne({ where: { empresaId: c.empresa.id } });
  const inteiras = new Map((await Missao.findAll({ where: { id: ids }, include: COM_GENTE })).map((m) => [m.id, m])), naOrdem = ids.map((id) => inteiras.get(id));
  igual((await lerParaAutonomo(ids, autonomo)).map((m) => verMissao(m, autonomo)), naOrdem.map((m) => verMissao(m, autonomo)));
  igual((await lerParaEmpresa(ids)).map((m) => paraGestor(m, gestor)), naOrdem.map((m) => paraGestor(m, gestor)));
  // Campo novo no formato que não entrou na leitura enxuta sairia vazio, sem erro: aqui ele acusa.
  const vigiar = (linha, modelo) => new Proxy(linha, { get: (x, k) => { assert(k in x || !(k in modelo.rawAttributes), `faltou ler ${modelo.name}.${String(k)}`); return x[k]; } });
  const vigiada = (m) => vigiar({ ...m, participacoes: m.participacoes.map((p) => (p.contaId ? vigiar(p, Participacao) : p)) }, Missao);
  (await lerParaAutonomo(ids, autonomo)).forEach((m) => verMissao(vigiada(m), autonomo)); (await lerParaEmpresa(ids)).forEach((m) => paraGestor(vigiada(m), gestor));
  assert.deepEqual([await lerParaAutonomo([], autonomo), await lerParaEmpresa([])], [[], []]);
});
test("a busca única da abertura traz as mesmas vagas que as três buscas de antes, na mesma ordem", async () => {
  const c = await cena(), contaId = c.a.conta.id, ids = [];
  for (let i = 0; i < 12; i++) ids.push((await novaMissao({ ...c, emHoras: 20 + ((i * 7) % 12) * 5, vagas: 1, pessoas: i % 4 === 3 ? [[c.b.conta, "reservada"]] : [], ...(i % 3 && { latitude: -23.5 - i / 50, longitude: -46.6 }) })).id);
  for (const [i, tipo] of [[1, "salva"], [5, "salva"], [3, "avise"], [5, "avise"], [7, "avise"]]) await ListaPessoa.create({ contaId, missaoId: ids[i], tipo });
  const todas = { minimo: "0", funcoes: [], dias: [], periodos: [], liberadas: false, estado: "todas" };
  for (const posicao of [{ latitude: null, longitude: null }, { latitude: -23.55, longitude: -46.63 }]) for (const distancia of ["todas", "10"]) for (const [marcadas, perto] of [[100, 200], [1, 4]]) {
    const quem = { contaId, posicao }, busca = async (f, limite) => (await buscarVagas(quem, { ...todas, distancia: "todas", ...f }, { limite, contar: false })).linhas.map((l) => l.id);
    const antes = [...await busca({ ordem: "cedo", lista: "salva" }, marcadas), ...await busca({ ordem: "cedo", lista: "avise" }, marcadas), ...await busca({ ordem: "perto", distancia }, perto)];
    assert(antes.length > 4); assert.deepEqual(await vagasDaAbertura(quem, { distancia, marcadas, perto }), antes);
  }
});
test("as consultas da abertura não crescem com as missões, e cada tabela pesada é lida o mínimo", async () => {
  const c = await cena(), abrir = async (n, rota) => { const [r, total] = await contarConsultas(() => n.get(rota)); assert.equal(r.status, 200); return { total, missoes: r.corpo.missions.length }; };
  const medir = async () => ({ pessoa: await abrir(c.a.n, "/v1/autonomo/base"), loja: await abrir(c.dono, "/v1/empresa/base") });
  await novaMissao({ ...c, pessoas: [[c.a.conta, "reservada"]] }); await medir(); const pouco = await medir();
  for (let i = 0; i < 25; i++) await novaMissao({ ...c, emHoras: 30 + i * 3, pessoas: [[c.b.conta, "reservada"]] });
  const muito = await medir();
  assert.deepEqual([pouco.pessoa.missoes, muito.pessoa.missoes, muito.loja.missoes], [1, 26, 26]);
  assert.deepEqual([muito.pessoa.total, muito.loja.total], [pouco.pessoa.total, pouco.loja.total]);
  // Voltar a buscar as vagas três vezes, ou a ficha duas, passa daqui. Consulta nova de verdade: aumente o número sabendo disso.
  assert(muito.pessoa.total <= LIMITE.pessoa, `a pessoa abre com ${muito.pessoa.total} consultas`); assert(muito.loja.total <= LIMITE.loja, `a loja abre com ${muito.loja.total} consultas`);
});
test("a resposta sai com a mesma versão e as mesmas marcas de antes, inteira e em partes", async () => {
  const c = await cena(); await novaMissao({ ...c, notas: "Aspas \" e acento é \u2028", pessoas: [[c.a.conta, "reservada"]] });
  for (const [n, rota] of [[c.a.n, "/v1/autonomo/base"], [c.dono, "/v1/empresa/base"]]) {
    const { corpo } = await n.get(rota), { partes, agora: _, versao, ...dados } = corpo, marca = (v, letras) => resumo(JSON.stringify(v)).slice(0, letras);
    assert.equal(versao, marca(dados, 27)); assert.deepEqual(partes, Object.fromEntries(Object.entries(dados).map(([nome, v]) => [nome, marca(v, 12)])));
    assert.deepEqual(Object.keys(corpo).slice(-3), ["partes", "agora", "versao"]);
    const tem = Object.entries({ ...partes, missions: "velha" }).map((x) => x.join(":")).join(","), r = await n.get(`${rota}?tem=${tem}`);
    assert.deepEqual(Object.keys(r.corpo), ["missions", "parcial", "partes", "agora", "versao"]); assert.deepEqual(r.corpo.missions, dados.missions);
  }
});
test("os repasses de uma pessoa têm índice, e a versão das regras é lida uma vez por consulta", async () => {
  const plano = async (sql) => sequelize.transaction(async (transaction) => { await sequelize.query("SET LOCAL enable_seqscan = off", { transaction }); return JSON.stringify((await sequelize.query(`EXPLAIN ${sql}`, { transaction }))[0]); });
  assert.match(await plano("SELECT 1 FROM repasses WHERE conta_id = '00000000-0000-4000-8000-000000000000' AND situacao = 'pago'"), /repasses_conta/);
  const { naJanelaSql } = await import("../../src/features/missoes/janela.service.js");
  assert.match(await plano(`SELECT 1 FROM missoes m WHERE ${naJanelaSql("now()")}`), /InitPlan/);
  assert.equal(await Participacao.count(), 0);
});
