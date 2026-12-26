import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { perfilBase } from "../../../src/features/autonomo-perfil/perfil-base.service.js";
import { decidirNota } from "../../../src/features/avaliacoes/decidir-nota.service.js";
import { enderecoFoto, fotosDePessoas, logosDe } from "../../../src/features/fotos/foto-endereco.service.js";
import { fichaDe } from "../../../src/features/missoes/requisitos.service.js";
import { conquistasEspeciais, pontuacao } from "../../../src/features/reputacao/pontuacao.service.js";
import { numerosAutonomo } from "../../../src/features/reputacao/numeros.service.js";
import { listarAvaliacoes } from "../../../src/features/avaliacoes/avaliacoes-listar.service.js";
import { ler } from "../../../src/providers/armazenamento/index.js";
import { encaixar, primeiroCorte } from "../../../src/utils/foto.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { contarConsultas, descer, limpar, modelos, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, somarDias, subir } from "../../apoio/index.js";

const { Arquivo, Auditoria, Contestacao, CursoFeito, Evento, Participacao, Repasse, sequelize } = modelos;
before(subir); after(descer); beforeEach(limpar);

const hoje = () => diaEm(agora());
/** Esquerda vermelha, direita azul: dá para saber o que o corte pegou. */
const imagem = async (w = 1200, h = 800, formato = "png") => {
  const azul = await sharp({ create: { width: Math.floor(w / 2), height: h, channels: 3, background: "#0000ff" } }).png().toBuffer();
  return sharp({ create: { width: w, height: h, channels: 3, background: "#ff0000" } }).composite([{ input: azul, left: Math.ceil(w / 2), top: 0 }]).toFormat(formato).toBuffer();
};
const cor = async (buf, x = 0.5, y = 0.5) => { const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true }); const i = (Math.floor(info.height * y) * info.width + Math.floor(info.width * x)) * 3; return data[i] > data[i + 2] ? "vermelho" : "azul"; };
const avaliada = async (loja, a, nota, extra = {}) => {
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30, pessoas: [[a.conta, "finalizada", { notaPessoa: nota, notaPessoaTexto: "Bom trabalho." }]], ...extra });
  return Participacao.findOne({ where: { missaoId: m.id, contaId: a.conta.id } });
};
/** Conta as consultas ao banco durante `fn`. */
const consultas = async (fn) => (await contarConsultas(fn))[1];

test("perfil: salva o que mudou, com os limites e textos do front", async () => {
  const a = await novoAutonomo({ endereco: "Rua A, 1, Centro", latitude: -23, longitude: -46 });
  const r = await a.n.patch("/v1/autonomo/perfil", { apelido: " Marina ", bio: "Gosto de atender.", experiencias: ["Vendas", "Vendas", "Estoque"], transporte: "moto", contatoNome: "Rui", contatoTelefone: "11900000000" });
  assert.equal(r.status, 200);
  assert.deepEqual([r.corpo.apelido, r.corpo.experiencias, r.corpo.transporte, r.corpo.contatoTelefone, r.corpo.endereco], ["Marina", ["Vendas", "Estoque"], "moto", "(11) 90000-0000", "Rua A, 1, Centro"]);
  await a.autonomo.reload(); assert.equal(a.autonomo.latitude, -23, "sem trocar o endereço, a posição fica");
  assert.equal((await a.n.patch("/v1/autonomo/perfil", { endereco: "Rua B, 2, Centro" })).status, 200);
  await a.autonomo.reload(); assert.equal(a.autonomo.latitude, null, "endereço novo apaga a posição antiga");
  assert.equal((await a.n.patch("/v1/autonomo/perfil", { apelido: "", contatoNome: "", contatoTelefone: "", transporte: "" })).corpo.apelido, "", "vazio apaga");
  const nega = async (corpo, texto, campo) => { const x = await a.n.patch("/v1/autonomo/perfil", corpo); assert.equal(x.status, 400, JSON.stringify(corpo)); if (texto) assert.equal(x.corpo.message, texto); if (campo) assert.equal(x.corpo.campo, campo); };
  await nega({ apelido: "x" }, "Escreva pelo menos 2 letras.", "apelido"); await nega({ apelido: "x".repeat(31) }, "Use até 30 letras."); await nega({ bio: "x".repeat(161) }, "Use até 160 letras.");
  await nega({ endereco: "" }, "Escreva pelo menos 2 letras."); await nega({ contatoTelefone: "123" }, "Use o DDD e o número. Exemplo: (11) 90000-0000"); await nega({ transporte: "jato" }); await nega({}, "Diga o que mudar.");
  for (const proibido of [{ email: "novo@exemplo.com" }, { telefone: "11911111111" }, { nome: "Outro Nome" }, { pix: "x" }]) await nega(proibido);
});
test("endereço em partes: a linha sai delas, cada falta diz o campo, e a linha sozinha limpa as partes", async () => {
  const a = await novoAutonomo({ endereco: "Rua A, 1, Centro" }), partes = { rua: "Praça da Sé", numero: "1", complemento: "Casa 2", bairro: "Sé", cidade: "São Paulo", uf: "SP" };
  assert.deepEqual((await a.n.get("/v1/autonomo/perfil")).corpo.enderecoPartes, {}, "quem só tinha a linha não quebra");
  const { status, corpo } = await a.n.patch("/v1/autonomo/perfil", { cep: "01001-000", endereco: "outra coisa", enderecoPartes: partes });
  assert.deepEqual([status, corpo.cep, corpo.endereco, corpo.enderecoPartes], [200, "01001-000", "Praça da Sé, 1, Casa 2, Sé, São Paulo, SP", partes]);
  assert.equal((await a.n.patch("/v1/autonomo/perfil", { enderecoPartes: { ...partes, complemento: "" } })).corpo.endereco, "Praça da Sé, 1, Sé, São Paulo, SP");
  for (const [campo, valor] of [["rua", ""], ["numero", ""], ["bairro", ""], ["cidade", ""], ["uf", "XX"], ["rua", "x".repeat(121)]]) assert.equal((await a.n.patch("/v1/autonomo/perfil", { enderecoPartes: { ...partes, [campo]: valor } })).status, 400, campo);
  assert.deepEqual((await a.n.patch("/v1/autonomo/perfil", { bio: "Oi" })).corpo.enderecoPartes.rua, "Praça da Sé", "outra mudança não mexe nele");
  assert.deepEqual((await a.n.patch("/v1/autonomo/perfil", { endereco: "Rua B, 2, Centro" })).corpo.enderecoPartes, {});
});
test("endereço em partes sem o CEP: o número muda, e o CEP e a distância ficam", async () => {
  const a = await novoAutonomo({ endereco: "Rua A, 1, Centro", cep: "01001000", latitude: -23.5, longitude: -46.6 }), partes = { rua: "Rua A", numero: "2", complemento: "", bairro: "Centro", cidade: "São Paulo", uf: "SP" };
  const { status, corpo } = await a.n.patch("/v1/autonomo/perfil", { enderecoPartes: partes });
  assert.deepEqual([status, corpo.cep, corpo.cepLocalizado, corpo.endereco], [200, "01001-000", true, "Rua A, 2, Centro, São Paulo, SP"]);
  assert.equal((await a.n.patch("/v1/autonomo/perfil", { endereco: "Rua B, 9, Centro" })).corpo.cep, "", "só a linha pode ser outro lugar: o CEP antigo sai");
});
test("perfil: só a própria pessoa, com sessão de autônomo", async () => {
  const a = await novoAutonomo(), { n: loja } = await novaEmpresa();
  for (const [m, c, b] of [["get", "/v1/autonomo/perfil"], ["patch", "/v1/autonomo/perfil", { bio: "x" }], ["get", "/v1/autonomo/agenda"], ["put", "/v1/autonomo/agenda", { dias: [] }], ["get", "/v1/autonomo/reputacao"], ["get", "/v1/autonomo/avaliacoes"], ["get", "/v1/autonomo/conquistas"], ["get", "/v1/autonomo/perfil-publico"], ["put", "/v1/conta/foto", Buffer.from("x")]]) {
    assert.equal((await navegador()[m](c, b)).status, 401, `${m} ${c} sem sessão`); assert.equal((await loja[m](c, b)).status, 401, `${m} ${c} da loja`);
  }
  await a.conta.update({ situacao: "desativada" }); assert.equal((await a.n.get("/v1/autonomo/perfil")).corpo.error, "conta-desativada");
});
test("conta nova: tudo vazio, 70 pontos e nada quebra", async () => {
  const a = await novoAutonomo({ nome: "Marina Alves Dias" });
  const { corpo: r } = await a.n.get("/v1/autonomo/reputacao");
  assert.deepEqual([r.rating, r.done, r.avaliacoes, r.score.value, r.score.isNew, r.presenca.rate, r.presenca.isNew, r.absences, r.cancels], [0, 0, 0, 70, true, null, true, [], []]);
  assert.deepEqual(r.seals.map((s) => s.steps.map((x) => x.text)), [["Você ainda não tem nota", "Faltam 10 missões"], ["Faltam 5 missões"]]);
  assert.deepEqual((await a.n.get("/v1/autonomo/avaliacoes")).corpo, { itens: [], proximo: null, total: 0, resumo: { media: 0, total: 0, distribuicao: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } } });
  const c = (await a.n.get("/v1/autonomo/conquistas")).corpo; assert.deepEqual([c.total, c.conquistadas], [16, 0]);
  const p = (await a.n.get("/v1/autonomo/perfil-publico")).corpo; assert.deepEqual([p.name, p.foto, p.presence, p.funcoes.length], ["Marina D.", "", null, 11]);
  const b = await perfilBase(a.autonomo, a.conta); assert.deepEqual([b.foto, b.fotoBase, b.fotoCorte, b.bloqueados, b.notasContestadas], ["", null, null, [], []]);
});
test("agenda: guarda a lista inteira, recusa passado e dia com missão, e mantém o histórico", async () => {
  const a = await novoAutonomo(), { empresa, unidades: [unidade] } = await novaEmpresa();
  const m = await novaMissao({ empresa, unidade, emHoras: 72, pessoas: [[a.conta, "reservada"]] });
  const [amanha, longe] = [somarDias(hoje(), 1), somarDias(hoje(), 200)];
  const r = await a.n.put("/v1/autonomo/agenda", { bloqueados: [longe, amanha, amanha], dias: ["1", "3"] });
  assert.equal(r.status, 200); assert.deepEqual([r.corpo.bloqueados, r.corpo.dias, r.corpo.missoes.map((x) => x.id)], [[amanha, longe], ["1", "3"], [m.id]]);
  const ocupado = await a.n.put("/v1/autonomo/agenda", { bloqueados: [amanha, m.dia] });
  assert.equal(ocupado.status, 422); assert.equal(ocupado.corpo.error, "dia-com-missao"); assert.deepEqual(ocupado.corpo.dias, [m.dia]);
  assert.equal((await a.n.put("/v1/autonomo/agenda", { bloqueados: [somarDias(hoje(), -1)] })).corpo.message, "Escolha hoje ou um dia à frente.");
  await a.conta.reload(); await a.conta.update({ preferencias: { ...a.conta.preferencias, bloqueados: [somarDias(hoje(), -9), amanha], meta: 500 } });
  const depois = await a.n.put("/v1/autonomo/agenda", { bloqueados: [somarDias(hoje(), -9)] });
  assert.deepEqual(depois.corpo.bloqueados, [somarDias(hoje(), -9)], "o dia que já passou continua no histórico");
  await a.conta.reload(); assert.equal(a.conta.preferencias.meta, 500, "as outras preferências não se perdem"); assert.deepEqual(depois.corpo.dias, ["1", "3"]);
  assert.equal((await a.n.put("/v1/autonomo/agenda", { bloqueados: ["2026-02-30"] })).status, 400); assert.equal((await a.n.put("/v1/autonomo/agenda", { dias: ["7"] })).status, 400);
  await m.update({ canceladaEm: agora() }); assert.equal((await a.n.put("/v1/autonomo/agenda", { bloqueados: [m.dia] })).status, 200, "missão cancelada libera o dia");
});
test("pontuação: as mesmas partes e pesos do front", () => {
  const p = (nota, feitas, faltas) => pontuacao({ nota, feitas, faltas, presenca: feitas + faltas ? Math.round((feitas / (feitas + faltas)) * 100) : null });
  assert.deepEqual(p(4.8, 23, 0), { value: 96, isNew: false, parts: [
    { id: "nota", name: "Nota das lojas", text: "4,8 de 5", got: 38, max: 40 }, { id: "presenca", name: "Presença", text: "100% das missões", got: 40, max: 40 }, { id: "feitas", name: "Experiência", text: "23 de 25 missões", got: 18, max: 20 }] });
  assert.deepEqual([p(0, 0, 0).value, p(0, 1, 0).value, p(0, 0, 1).value, p(5, 100, 0).value], [70, 70, 0, 100]);
});
test("o que falta para a conquista bate com quem decide (fichaDe)", async () => {
  const loja = await novaEmpresa();
  for (const [notas, faltas] of [[[5, 5, 5, 5, 5], 0], [Array(10).fill(5), 0], [Array(10).fill(4), 0], [Array(18).fill(5), 1], [Array(19).fill(5), 1]]) {
    const a = await novoAutonomo();
    const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30 });
    // A mesma missão não aceita a pessoa duas vezes: cada linha tem a dela.
    for (const n of notas) await avaliada(loja, a, n);
    for (let i = 0; i < faltas; i++) await Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "falta" });
    const ficha = await fichaDe(a.conta.id);
    for (const s of conquistasEspeciais(ficha, [])) assert.equal(s.steps.every((x) => x.ok), s.ok, `${s.id}: ${notas.length} notas ${notas[0]}, ${faltas} faltas`);
  }
});
test("reputação, números e conquistas contam o mesmo", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo({ bio: "Oi", experiencias: ["Vendas"] });
  await avaliada(loja, a, 5); await avaliada(loja, a, 4, { funcao: "estoque" }); await avaliada(loja, a, 5, { funcao: "limpeza" });
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -50, pessoas: [[a.conta, "falta"]] });
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: 50, pessoas: [[a.conta, "saiu"]] });
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], funcao: "inventario" });
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], exige: { rating: 0, trainings: [], seal: "confianca" } });
  await Repasse.bulkCreate([{ contaId: a.conta.id, dia: "2026-12-11", tipo: "semanal", centavos: 8050, situacao: "pago" }, { contaId: a.conta.id, dia: "2026-12-18", tipo: "semanal", centavos: 1000, situacao: "falhou" }]);
  const { corpo: r } = await a.n.get("/v1/autonomo/reputacao");
  assert.deepEqual([r.rating, r.done, r.presenca], [4.7, 3, { rate: 75, isNew: false, faltas: 1, cancelamentos: 1 }]);
  assert.deepEqual([r.distribuicao[5], r.distribuicao[4], r.absences.length, r.cancels[0].on], [2, 1, 1, hoje()]);
  const confianca = r.seals.find((s) => s.id === "confianca"); assert.deepEqual([confianca.roles, confianca.asked], [[{ id: "inventario", name: "Inventário", jobs: 1 }], 1]);
  assert.match(confianca.steps[1].text, /Faltam 7 missões sem nova falta/);
  const n = await numerosAutonomo(a.conta.id);
  assert.deepEqual([n.avaliacoes, n.cincoEstrelas, n.funcoesFeitas, n.pixRecebidos, n.totalRecebido, n.faltas, n.seals], [3, 2, 3, 1, 80.5, 1, { confianca: false, pontual: false }]);
  assert.deepEqual(n.pontuacao, r.score);
  const { itens } = (await a.n.get("/v1/autonomo/conquistas")).corpo; const uma = (nome) => itens.find((i) => i.name === nome);
  assert.deepEqual(uma("Dez missões"), { group: "Missões", name: "Dez missões", text: "Dez missões cumpridas", now: 3, max: 10, ok: false, left: "3 de 10" });
  assert.deepEqual([uma("Faz de tudo").ok, uma("Boa apresentação").ok, uma("Presença certa").left, uma("Cinco Pix").now, uma("Muito bem avaliado").left], [true, true, "Com falta", 1, "Sua nota é 4,7"]);
});
test("avaliações: páginas de 10, filtros, e 300 sem uma consulta por linha", async () => {
  const lojas = [await novaEmpresa(), await novaEmpresa()], a = await novoAutonomo();
  const pouco = await consultas(() => a.n.get("/v1/autonomo/avaliacoes"));
  for (let i = 0; i < 300; i++) await avaliada(lojas[i % 2], a, 1 + (i % 5), { emHoras: -30 - i });
  let cursor = "", vistos = [], paginas = 0;
  do { const { corpo } = await a.n.get(`/v1/autonomo/avaliacoes?${cursor ? `cursor=${cursor}` : ""}`); assert.equal(corpo.total, 300); vistos.push(...corpo.itens); cursor = corpo.proximo; paginas++; } while (cursor);
  assert.deepEqual([paginas, vistos.length, new Set(vistos.map((v) => v.id)).size], [30, 300, 300]);
  assert(vistos.every((v, i) => !i || v.date <= vistos[i - 1].date), "da mais nova para a mais antiga");
  assert.deepEqual(Object.keys(vistos[0]).sort(), ["contestacao", "date", "foto", "id", "place", "role", "stars", "text"]);
  const ate3 = (await a.n.get("/v1/autonomo/avaliacoes?estrelas=3&limite=50")).corpo; assert.equal(ate3.total, 180); assert(ate3.itens.every((i) => i.stars <= 3));
  assert.equal((await a.n.get("/v1/autonomo/avaliacoes?estrelas=5")).corpo.total, 60);
  assert((await consultas(() => a.n.get("/v1/autonomo/avaliacoes?limite=50"))) <= pouco + 2); assert(pouco > 3, "a contagem de consultas funciona");
  assert.equal((await a.n.get("/v1/autonomo/avaliacoes?cursor=xx")).status, 400); assert.equal((await a.n.get("/v1/autonomo/avaliacoes?estrelas=2")).status, 400);
});
test("contestar: uma por avaliação, com motivo; retirar e pedir de novo", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo(), outro = await novoAutonomo();
  const p = await avaliada(loja, a, 2); const naMissao = await p.getMissao(); const url = `/v1/avaliacoes/${p.id}/contestacao`; const corpo = { motivo: "A nota foi por engano", texto: " Era outra pessoa. " };
  assert.equal((await a.n.post(url, { texto: "x" })).corpo.message, "Escolha um motivo."); assert.equal((await a.n.post(url, { ...corpo, texto: "x".repeat(401) })).status, 400);
  assert.equal((await outro.n.post(url, corpo)).status, 404, "a avaliação de outra pessoa não existe");
  const rs = await Promise.all([1, 2, 3].map(() => a.n.post(url, corpo))); assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409, 409]);
  const feito = rs.find((r) => r.status === 201).corpo; assert.deepEqual(feito, { id: p.id, motivo: corpo.motivo, texto: "Era outra pessoa.", data: hoje(), situacao: "analise", resposta: "" });
  assert.deepEqual((await perfilBase(a.autonomo, a.conta)).notasContestadas, [{ ...feito, role: "caixa", date: naMissao.dia, stars: 2, place: loja.empresa.nome }], "diz qual avaliação era"); assert.equal((await a.n.get("/v1/autonomo/avaliacoes")).corpo.itens[0].contestacao.situacao, "analise");
  const naLoja = await listarAvaliacoes({ contaId: a.conta.id }, { estrelas: "todas", limite: 10 }); assert.deepEqual([naLoja.total, "contestacao" in naLoja.itens[0]], [1, false], "a loja não sabe da contestação");
  assert.equal((await a.n.delete(url)).status, 204); assert.equal((await a.n.delete(url)).status, 204, "repetir não é erro");
  const chave = { "idempotency-key": "k1" }; const [x, y] = [await a.n.post(url, corpo, chave), await a.n.post(url, corpo, chave)];
  assert.deepEqual([x.status, y.status, y.corpo], [201, 201, x.corpo]); assert.equal(await Contestacao.count({ where: { situacao: "analise" } }), 1);
  const sem = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -9, pessoas: [[a.conta, "finalizada"]] });
  assert.equal((await a.n.post(`/v1/avaliacoes/${(await Participacao.findOne({ where: { missaoId: sem.id } })).id}/contestacao`, corpo)).status, 404, "sem nota não há o que contestar");
});
test("a equipe decide: aceitar tira a nota da conta, negar mantém, e ninguém decide duas vezes", async () => {
  const loja = await novaEmpresa(), a = await novoAutonomo(), { conta: equipe } = await novaEquipe();
  const [ruim, boa] = [await avaliada(loja, a, 1), await avaliada(loja, a, 5)];
  for (const p of [ruim, boa]) await a.n.post(`/v1/avaliacoes/${p.id}/contestacao`, { motivo: "Fui tratado mal" });
  const pedido = (p) => Contestacao.findOne({ where: { participacaoId: p.id } });
  const id = (await pedido(ruim)).id;
  const rs = await Promise.allSettled([decidirNota(equipe, id, { aceita: true, resposta: "A loja confirmou o engano." }), decidirNota(equipe, id, { aceita: false, resposta: "x" })]);
  assert.deepEqual(rs.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  const aceita = (await pedido(ruim)).situacao === "aceita"; // quem chegou primeiro
  await decidirNota(equipe, (await pedido(boa)).id, { aceita: false, resposta: "A nota vale." });
  assert.equal((await fichaDe(a.conta.id)).nota, aceita ? 5 : 3); assert.equal(await Evento.count({ where: { contaId: a.conta.id } }), 2);
  const vistas = (await perfilBase(a.autonomo, a.conta)).notasContestadas; assert.equal(vistas.length, 2);
  assert.deepEqual([vistas.find((v) => v.id === ruim.id).stars, vistas.find((v) => v.id === boa.id).resposta], [1, "A nota vale."], "a nota retirada ainda diz quantas estrelas tinha");
  const r = await a.n.delete(`/v1/avaliacoes/${boa.id}/contestacao`); assert.deepEqual([r.status, r.corpo.error], [422, "ja-respondida"]);
  assert.equal((await a.n.post(`/v1/avaliacoes/${boa.id}/contestacao`, { motivo: "Fui tratado mal" })).status, 409, "respondida não volta para a fila");
  if (aceita) assert.equal((await Auditoria.findOne({ where: { acao: "nota.retirar" } })).detalhe.estrelas, 1, "o original fica na auditoria");
});
test("cursos: 17, concluir é idempotente e guarda a primeira data", async () => {
  const a = await novoAutonomo(); const { corpo } = await a.n.get("/v1/cursos");
  assert.equal(corpo.itens.length, 17); assert.deepEqual([corpo.itens.find((c) => c.id === "acougue").minutes, corpo.itens.find((c) => c.id === "acougue").points.length, corpo.itens.find((c) => c.id === "higiene").minutes, corpo.itens.filter((c) => c.minutes === 3).length], [5, 7, 4, 15]);
  const antes = new Date(agora() - 3 * 36e5).toISOString();
  const r = await a.n.post("/v1/cursos/padaria/concluir", undefined, { "x-feito-em": antes }); assert.deepEqual([r.status, r.corpo.trainings, r.corpo.curso.libera], [200, ["padaria"], true]);
  await Promise.all([1, 2, 3].map(() => a.n.post("/v1/cursos/padaria/concluir"))); assert.equal(await CursoFeito.count(), 1); assert.equal((await CursoFeito.findOne()).em.toISOString(), antes);
  assert.equal((await a.n.post("/v1/cursos/astronauta/concluir")).status, 404); assert.equal((await navegador().get("/v1/cursos")).status, 401);
  const loja = await novaEmpresa(); assert.equal((await loja.n.get("/v1/cursos")).status, 200); assert.equal((await loja.n.post("/v1/cursos/caixa/concluir")).status, 401);
  assert.equal((await a.n.get("/v1/autonomo/perfil-publico")).corpo.funcoes.some((f) => f.id === "padaria"), true, "a função abriu");
});
test("o corte é o mesmo do front", () => {
  const foto = { w: 1200, h: 800 };
  assert.deepEqual(encaixar(foto, { x: 9, y: 9, z: 1, r: 0 }), { x: 0.25, y: 0, z: 1, r: 0 }); assert.deepEqual(encaixar(foto, { x: 9, y: -9, z: 9, r: 90 }), { x: 1.5, y: -2.5, z: 4, r: 90 });
  assert.equal(primeiroCorte({ w: 600, h: 1200 }).y, 0.18);
});
test("foto: envia, corta, ajusta, troca e remove; nada sobra no disco", async () => {
  const a = await novoAutonomo();
  const r = await a.n.put("/v1/conta/foto", await imagem()); assert.equal(r.status, 200);
  assert.deepEqual([r.corpo.fotoBase.w, r.corpo.fotoBase.h, r.corpo.fotoCorte], [1200, 800, { x: 0, y: 0, z: 1, r: 0 }]);
  for (const t of [64, 128, 512]) { const f = await a.n.get(r.corpo.foto.replace(/512$/, t)); assert.equal(f.status, 200); assert.equal(f.cabecalhos.get("content-type"), "image/webp"); const m = await sharp(f.corpo).metadata(); assert.deepEqual([m.width, m.height, m.format], [t, t, "webp"]); }
  assert.equal((await a.n.get(r.corpo.fotoBase.src)).cabecalhos.get("content-type"), "image/jpeg");
  const lado = async (corte) => { const x = await a.n.patch("/v1/conta/foto", corte); assert.equal(x.status, 200); return { x, cor: await cor((await a.n.get(x.corpo.foto)).corpo) }; };
  assert.equal((await lado({ x: 0.8, y: 0, z: 2, r: 0 })).cor, "vermelho", "arrastar para a direita mostra a esquerda"); assert.equal((await lado({ x: -0.8, y: 0, z: 2, r: 0 })).cor, "azul");
  const virada = await lado({ x: 0, y: 0.8, z: 2, r: 90 }); assert.equal(virada.cor, "vermelho", "girada, a esquerda fica em cima"); assert.deepEqual(virada.x.corpo.fotoCorte, { x: 0, y: 0.8, z: 2, r: 90 });
  const antigos = (await Arquivo.findAll()).map((f) => f.id);
  const nova = await a.n.put("/v1/conta/foto?x=0&y=0.1&z=1.5&r=0", await imagem(600, 900, "jpeg")); assert.deepEqual(nova.corpo.fotoCorte, { x: 0, y: 0.1, z: 1.5, r: 0 });
  assert.equal(await Arquivo.count(), 5); for (const id of antigos) await assert.rejects(ler(id)); assert.equal((await a.n.get(virada.x.corpo.foto)).status, 404);
  assert.equal((await a.n.delete("/v1/conta/foto")).status, 204); assert.equal(await Arquivo.count(), 0); assert.equal((await a.n.get(nova.corpo.foto)).status, 404);
  assert.equal((await a.n.delete("/v1/conta/foto")).status, 204); assert.equal((await a.n.patch("/v1/conta/foto", { x: 0, y: 0, z: 1, r: 0 })).status, 404);
});
test("foto: recusa o que não é imagem e o que é grande demais", async () => {
  const a = await novoAutonomo(); const erro = async (corpo, q = "") => { const r = await a.n.put(`/v1/conta/foto${q}`, corpo); return [r.status, r.corpo.message]; };
  assert.deepEqual(await erro(Buffer.from("não é foto")), [400, "Não deu para abrir esta foto. Tente uma em JPG ou PNG."]); assert.deepEqual(await erro(Buffer.from("%PDF-1.4 x")), [400, "Escolha um arquivo de imagem."]);
  assert.deepEqual(await erro(undefined), [400, "Escolha um arquivo de imagem."]); assert.deepEqual(await erro(Buffer.alloc(21e6)), [413, "A foto passa de 20 MB. Escolha uma menor."]);
  assert.equal((await erro(await imagem(), "?x=0&y=0&z=9&r=0"))[0], 400); assert.equal((await erro(await imagem(), "?x=0"))[0], 400); assert.equal((await erro(await imagem(), "?x=0&y=0&z=1&r=45"))[0], 400);
  assert.equal(await Arquivo.count(), 0);
});
test("foto: repetir com a mesma chave não troca, e envios juntos deixam uma só", async () => {
  const a = await novoAutonomo(), foto = await imagem(), chave = { "idempotency-key": "f1" };
  const [x, y] = [await a.n.put("/v1/conta/foto", foto, chave), await a.n.put("/v1/conta/foto", foto, chave)]; assert.equal(x.corpo.foto, y.corpo.foto);
  assert.equal((await a.n.put("/v1/conta/foto", await imagem(500, 500), chave)).status, 409, "outra imagem com a mesma chave");
  const rs = await Promise.all([1, 2, 3, 4].map(() => a.n.put("/v1/conta/foto", foto))); assert(rs.every((r) => r.status === 200)); assert.equal(await Arquivo.count(), 5);
  assert.equal((await a.n.get((await perfilBase(a.autonomo, a.conta)).foto)).status, 200);
});
test("quem vê a foto: a pessoa e a loja onde reservou, se ela deixar", async () => {
  const a = await novoAutonomo(), outra = await novoAutonomo(), loja = await novaEmpresa({ unidades: ["Centro", "Vila"] }), longe = await novaEmpresa();
  const { corpo } = await a.n.put("/v1/conta/foto", await imagem()); const id = corpo.foto.split("/")[4]; const naLoja = enderecoFoto(id, "empresa"), base = corpo.fotoBase.src.split("/")[4];
  const { n: daVila } = await novoGestor(loja.empresa, "gerente", loja.unidades[1].id);
  assert.equal((await loja.n.get(naLoja)).status, 404, "ainda não reservou ali");
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], pessoas: [[a.conta, "reservada"]] });
  assert.equal((await loja.n.get(naLoja)).status, 200); assert.equal((await longe.n.get(naLoja)).status, 404); assert.equal((await daVila.get(naLoja)).status, 404, "gestor de outra unidade");
  assert.equal((await outra.n.get(corpo.foto)).status, 404); assert.equal((await navegador().get(corpo.foto)).status, 401);
  assert.equal((await loja.n.get(`/v1/fotos/empresa/${base}/inteira`)).status, 404, "a foto inteira é só da pessoa"); assert.equal((await loja.n.get(`/v1/fotos/empresa/${base}/128`)).status, 404);
  assert.equal((await fotosDePessoas([a.conta.id, outra.conta.id])).get(a.conta.id), naLoja);
  await a.conta.reload(); await a.conta.update({ preferencias: { fotoLojas: false } }); assert.equal((await loja.n.get(naLoja)).status, 404); assert.equal((await fotosDePessoas([a.conta.id])).size, 0);
  assert.equal((await a.n.get(corpo.foto)).status, 200, "ela continua vendo"); assert.deepEqual([(await a.n.get("/v1/autonomo/perfil-publico")).corpo.foto, (await a.n.get("/v1/autonomo/perfil-publico")).corpo.fotoLojas], ["", false]);
  await a.conta.update({ preferencias: {} }); await Participacao.update({ situacao: "saiu" }, { where: { missaoId: m.id } }); assert.equal((await loja.n.get(naLoja)).status, 404, "saiu da missão");
});
test("logo: quem cuida da conta troca; todos os gestores e os autônomos veem", async () => {
  const loja = await novaEmpresa(), outra = await novaEmpresa(), a = await novoAutonomo(), gerente = await novoGestor(loja.empresa, "gerente"), socio = await novoGestor(loja.empresa, "dono");
  assert.equal((await gerente.n.put("/v1/empresa/foto", await imagem())).status, 403); assert.equal((await a.n.put("/v1/empresa/foto", await imagem())).status, 401);
  const { corpo } = await loja.n.put("/v1/empresa/foto", await imagem()); const id = corpo.foto.split("/")[4];
  assert.equal((await gerente.n.get(corpo.foto)).status, 200); assert.equal((await outra.n.get(corpo.foto)).status, 404); assert.equal((await gerente.n.get(corpo.fotoBase.src)).status, 404);
  const doAutonomo = (await logosDe([loja.empresa.id, outra.empresa.id])).get(loja.empresa.id); assert.equal(doAutonomo, enderecoFoto(id, "autonomo")); assert.equal((await a.n.get(doAutonomo)).status, 200);
  assert.equal((await a.n.get(`/v1/fotos/autonomo/${corpo.fotoBase.src.split("/")[4]}/inteira`)).status, 404);
  const p = await avaliada(loja, a, 5); assert.equal((await a.n.get("/v1/autonomo/avaliacoes")).corpo.itens.find((i) => i.id === p.id).foto, doAutonomo);
  const nova = await socio.n.put("/v1/empresa/foto", await imagem(400, 400)); assert.equal(nova.status, 200); assert.equal(await Arquivo.count(), 5, "outro responsável troca a mesma logo");
  assert.equal((await loja.n.patch("/v1/empresa/foto", { x: 0, y: 0, z: 2, r: 0 })).corpo.fotoCorte.z, 2); assert.equal((await loja.n.delete("/v1/empresa/foto")).status, 204); assert.equal(await Arquivo.count(), 0);
});
