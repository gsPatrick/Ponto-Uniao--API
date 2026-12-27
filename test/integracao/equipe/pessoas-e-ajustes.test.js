/** O que as páginas Pessoas, Empresas, Cursos, Comunidade, Dicas, Registro e Configurações do admin precisam para não contar nem adivinhar nada na tela. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { trocarSessoesPorRegistros } from "../../../src/features/registros-acesso/registros-acesso.service.js";
import { ACOES_DA_EQUIPE } from "../../../src/config/acoes-da-equipe.js";
import { sequelize } from "../../../src/models/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { agora } from "../../../src/utils/relogio.js";
import { FOTO } from "../../apoio/anexos.js";
import { contarConsultas, CPF, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, SENHA, subir } from "../../apoio/index.js";
import { novaTurma } from "../../apoio/turmas.js";

const E = "/v1/equipe", HORA = 36e5, NADA = randomUUID();
before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const nega = (r, status, error) => { assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo).slice(0, 300)); return r.corpo; };
const q = encodeURIComponent, antes = (h) => new Date(+agora() - h * HORA);
const perfil = async (a, nome) => M.ComunidadePerfil.create({ contaId: a.conta.id, nome, mostra: {} });
const item = (a, texto, extra = {}) => M.ComunidadeItem.create({ contaId: a.conta.id, assunto: "conversa", texto, situacao: "analise", ...extra });
const denuncia = (itemId, contaId) => sequelize.query("INSERT INTO comunidade_denuncias (conta_id, item_id, motivo) VALUES (:contaId, :itemId, 'ofensa')", { replacements: { contaId, itemId } });

test("comunidade: tudo em uma lista, o mais denunciado primeiro, com contagens, busca sem acento e quando saiu", async () => {
  const { n } = await novaEquipe(), [a, b, c] = [await novoAutonomo(), await novoAutonomo(), await novoAutonomo()], F = `${E}/comunidade/fila`;
  assert.deepEqual(ok(await n.get(`${F}?filtro=todos`)), { itens: [], proximo: null, total: 0, quantos: { analise: 0, denuncias: 0, contestacoes: 0, retiradas: 0, todos: 0, fora: 0 } });
  await perfil(a, "Lia"); await perfil(b, "João"); const no = { situacao: "publicada", publicadoEm: agora() };
  const um = await item(a, "Espera a equipe"), dois = await item(b, "Promoção no açougue", no), tres = await item(a, "Outra", no), quatro = await item(a, "Já saiu", { situacao: "retirada", motivo: "Propaganda" });
  await denuncia(dois.id, a.conta.id); await denuncia(dois.id, c.conta.id); await denuncia(tres.id, b.conta.id);
  const l = ok(await n.get(`${F}?filtro=todos`)); assert.deepEqual(l.itens.map((i) => i.id), [dois.id, tres.id, um.id]); assert.deepEqual(l.quantos, { analise: 1, denuncias: 2, contestacoes: 0, retiradas: 1, todos: 3, fora: 1 });
  assert.deepEqual([l.itens[0].rosto, l.itens[0].saiuEm], ["", null]); assert.ok(!JSON.stringify(l).includes(c.conta.id), "quem denunciou nunca aparece");
  const fora = ok(await n.get(`${F}?filtro=fora`)); assert.deepEqual([fora.total, fora.itens[0].id, !!fora.itens[0].saiuEm], [1, quatro.id, true]);
  await sequelize.query("INSERT INTO comunidade_contestacoes (item_id, texto) VALUES (:id, 'Olhe de novo')", { replacements: { id: quatro.id } });
  assert.deepEqual([ok(await n.get(`${F}?filtro=fora`)).total, ok(await n.get(`${F}?filtro=todos`)).total], [0, 4], "quem pediu revisão volta para decidir");
  assert.equal(ok(await n.get(`${F}?filtro=todos&busca=${q("JOAO acougue")}`)).total, 1); assert.equal(ok(await n.get(`${F}?filtro=todos&busca=${q("100%_")}`)).total, 0); assert.equal((await n.get(`${F}?filtro=outro`)).status, 400);
});
test("tirar e limitar: uma decisão só; o que já estava parado continua, e nada muda sem motivo", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), p = await perfil(a, "Lia"), x = await item(a, "Um"), y = await item(a, "Dois"), url = (i) => `${E}/comunidade/itens/${i.id}/decisao`;
  nega(await n.post(url(x), { decisao: "retirar", limitar: true }), 400, "dado-invalido"); assert.equal((await x.reload()).situacao, "analise");
  const r = ok(await n.post(url(x), { decisao: "retirar", limitar: true, motivo: "Propaganda ou venda" })); assert.deepEqual([r.situacao, r.perfil.id, r.perfil.situacao], ["retirada", p.id, "parado"]); assert.equal((await p.reload()).motivo, "Propaganda ou venda");
  assert.equal(ok(await n.post(url(y), { decisao: "retirar", limitar: true, motivo: "Outro motivo" })).perfil.motivo, "Propaganda ou venda"); assert.equal(await M.Auditoria.count({ where: { acao: "comunidade.perfil-parar" } }), 1);
  await p.update({ vistoEm: new Date(+agora() + HORA) }); const fora = ok(await n.get(`${E}/comunidade/fila?filtro=fora`)); assert.equal(fora.total, 3);
  const parou = await M.Auditoria.findOne({ where: { acao: "comunidade.perfil-parar" } }); assert.equal(+new Date(fora.itens.find((i) => i.tipo === "perfil").saiuEm), +parou.em, "visitar a Comunidade não muda quando o perfil parou");
});
test("dicas: contagem das três abas, busca e a data da decisão", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo({ nome: "Zélia Prado" }), nova = (texto) => M.Dica.create({ contaId: a.conta.id, assunto: "", texto, situacao: "analise" });
  assert.deepEqual(ok(await n.get(`${E}/dicas`)).quantas, { analise: 0, publicada: 0, recusada: 0 });
  const x = await nova("Leve água"), y = await nova("Chegue cedo"); let l = ok(await n.get(`${E}/dicas?busca=${q("zelia agua")}`)); assert.deepEqual([l.total, l.itens[0].id, l.itens[0].decididaEm, l.itens[0].rosto, !!l.itens[0].em], [1, x.id, null, "", true]);
  ok(await n.post(`${E}/dicas/${x.id}/decisao`, { decisao: "publicar", assunto: "cuidado" })); ok(await n.post(`${E}/dicas/${y.id}/decisao`, { decisao: "publicar", assunto: "cuidado" }));
  l = ok(await n.get(`${E}/dicas?situacao=publicada`)); assert.deepEqual([l.quantas, l.itens.map((i) => i.id), l.itens.every((i) => i.decididaEm)], [{ analise: 0, publicada: 2, recusada: 0 }, [y.id, x.id], true]);
  // Do mural para recusada, e de volta: a tela promete as duas.
  assert.equal(ok(await n.post(`${E}/dicas/${x.id}/decisao`, { decisao: "recusar", motivo: "Já existe uma dica assim" })).situacao, "recusada"); assert.equal(ok(await n.post(`${E}/dicas/${x.id}/decisao`, { decisao: "publicar", assunto: "cuidado" })).situacao, "publicada");
});
test("turmas: quem falta marcar em cada linha, a aba Passadas, a busca e os endereços já usados", async () => {
  const eq = await novaEquipe(), { n } = eq, a = await novoAutonomo(), T = `${E}/turmas`; assert.deepEqual(ok(await n.get(`${T}/enderecos`)), { itens: [] }); assert.equal(ok(await n.get(`${T}?situacao=encerradas`)).total, 0);
  const [nova, feita, falta, fora] = [await novaTurma(eq, { place: "Rua A, 1" }), await novaTurma(eq, { name: "Padaria", place: "Praça São João, 2" }), await novaTurma(eq, { place: "Rua A, 1" }), await novaTurma(eq, { place: "Rua C, 3" })];
  const passou = { inicioEm: antes(5), fimEm: antes(2) }, entra = (t, situacao) => M.TurmaInscricao.create({ turmaId: t.id, contaId: a.conta.id, situacao, inscritaEm: antes(9), regraVersao: 1 });
  for (const [t, dados] of [[feita, passou], [falta, passou], [fora, { canceladaEm: agora(), canceladaMotivo: "Sem instrutor" }]]) await (await M.Turma.findByPk(t.id)).update(dados);
  await entra(nova, "inscrita"); await entra(feita, "concluiu"); await entra(falta, "inscrita"); await entra(fora, "inscrita");
  const ids = async (s) => ok(await n.get(`${T}?${s}`)).itens.map((t) => [t.id, t.porMarcar]).toSorted();
  assert.deepEqual(await ids("situacao=proximas"), [[nova.id, 0]]); assert.deepEqual(await ids("situacao=encerradas"), [[feita.id, 0], [fora.id, 0]].toSorted()); assert.deepEqual(await ids("situacao=marcar"), [[falta.id, 1]]); assert.equal((await ids("situacao=passadas")).find(([id]) => id === falta.id)[1], 1);
  assert.deepEqual(await ids(`situacao=encerradas&busca=${q("praca joao")}`), [[feita.id, 0]]); assert.deepEqual(await ids(`situacao=marcar&busca=${q("rua a")}`), [[falta.id, 1]]); assert.deepEqual(await ids(`situacao=marcar&busca=${q("rua 3")}`), []);
  const todas = ok(await n.get(`${T}?situacao=todas&pessoas=sim`)); assert.equal(todas.total, 4); assert.deepEqual(todas.itens.map((t) => t.people.length), todas.itens.map((t) => t.taken)); assert.ok(todas.itens.some((t) => t.people.length)); assert.equal(ok(await n.get(T)).itens[0].people, undefined);
  assert.deepEqual(await ids("situacao=feitas"), [[feita.id, 0]]); assert.deepEqual(ok(await n.get(T)).quantas, { proximas: 1, marcar: 1, encerradas: 2, feitas: 1, canceladas: 1 }); assert.equal(ok(await n.get(`${T}?busca=padaria`)).quantas.encerradas, 1);
  assert.deepEqual(ok(await n.get(`${T}/enderecos`)).itens.toSorted(), ["Praça São João, 2", "Rua A, 1", "Rua C, 3"]);
});
test("contas: missões feitas, unidades, saldo, busca pela cidade e sem acento, e quem quer sair na frente", async () => {
  const { n } = await novaEquipe(), ana = await novoAutonomo({ nome: "Ana", cep: "93510000" }), jose = await novoAutonomo({ nome: "José Órfão" }), l = await novaEmpresa({ nome: "Sol", modo: "saldo", unidades: ["Centro", "Vila"] }); await novaEmpresa({ nome: "Bar", modo: "fatura" });
  await sequelize.query("INSERT INTO posicoes_cep (cep, latitude, longitude, cidade, uf, em) VALUES ('93510000', -29.6, -51.1, 'Novo Hamburgo', 'RS', now())"); await jose.conta.update({ exclusaoPedidaEm: agora() });
  await novaMissao({ empresa: l.empresa, unidade: l.unidades[0], emHoras: -30, pessoas: [[ana.conta, "finalizada"]] }); await M.Movimento.create({ unidadeId: l.unidades[0].id, tipo: "recarga", centavos: 12345, texto: "Pix", chave: randomUUID(), em: agora() });
  const pede = async (s) => ok(await n.get(`${E}/contas?area=${s}`)).itens; assert.deepEqual((await pede("autonomo")).map((c) => [c.nome, c.missoesFeitas]), [["José Órfão", 0], ["Ana", 1]]);
  for (const [busca, nome] of [["hamburgo", "Ana"], ["ana novo rs", "Ana"], ["jose orfao", "José Órfão"]]) assert.deepEqual((await pede(`autonomo&busca=${q(busca)}`)).map((c) => c.nome), [nome], busca); assert.equal((await pede(`autonomo&busca=${q("%")}`)).length, 0);
  assert.deepEqual((await pede("empresa")).map((e) => [e.nome, e.modo, e.unidades, e.saldo]), [["Bar", "fatura", 1, null], ["Sol", "saldo", 2, 123.45]]);
});
test("ver dados: completos só ao pedir, fora da memória do navegador e sempre na auditoria, sem os dados", async () => {
  const { n, conta } = await novaEquipe(), a = await novoAutonomo(), l = await novaEmpresa();
  const r = await n.post(`${E}/contas/autonomo/${a.conta.id}/dados`); const d = ok(r); assert.deepEqual([d.cpf, d.email], [CPF, a.conta.email]); assert.equal(r.cabecalhos.get("cache-control"), "no-store"); assert.ok(d.pix === null || !d.pix.chave.includes("•"));
  const e = ok(await n.post(`${E}/contas/empresa/${l.empresa.id}/dados`)); assert.deepEqual(Object.keys(e).toSorted(), ["area", "cnpj", "cpfDeQuemAssina", "email", "id", "razao", "telefone"]);
  const log = await M.Auditoria.findAll({ where: { acao: "conta.ver" } }); assert.deepEqual(log.map((x) => [x.contaId, x.detalhe]), [[conta.id, { area: "autonomo" }], [conta.id, { area: "empresa" }]]);
  nega(await n.post(`${E}/contas/autonomo/${NADA}/dados`), 404, "nao-existe"); assert.equal((await l.n.post(`${E}/contas/empresa/${l.empresa.id}/dados`)).status, 401); assert.equal(await M.Auditoria.count({ where: { acao: "conta.ver" } }), 2);
});
test("reativar guarda o motivo só para a equipe, e a chave pelo CPF não precisa ser escrita", async () => {
  const { n, conta } = await novaEquipe(), a = await novoAutonomo(), url = `${E}/contas/autonomo/${a.conta.id}/situacao`; await conta.update({ senhaHash: await guardarSenha(SENHA) }); ok(await n.post(url, { situacao: "desativada", motivo: "Pediu uma pausa longa." }));
  const chave = `${E}/pessoas/${a.conta.id}/chave-pix`, quem = { senha: SENHA, identidade: "Conferi por vídeo com o documento." }; assert.equal((await n.put(chave, { tipo: "email", ...quem })).status, 400);
  ok(await n.put(chave, { tipo: "cpf", ...quem })); assert.equal(ok(await n.post(`${E}/contas/autonomo/${a.conta.id}/dados`)).pix.chave, CPF.replace(/\D/g, ""));
  assert.equal(ok(await n.post(url, { situacao: "ativa", motivo: "A pessoa explicou tudo." })).motivo, ""); assert.equal((await M.Auditoria.findOne({ where: { acao: "conta.reativar" } })).detalhe.motivo, "A pessoa explicou tudo.");
  await M.Conta.update({ situacao: "desativada" }, { where: { id: a.conta.id } }); ok(await n.post(url, { situacao: "ativa" }));
});
test("ficha: as notas contestadas, com as estrelas mesmo depois de retirada", async () => {
  const { n } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol" }), a = await novoAutonomo(), onde = { empresa: l.empresa, unidade: l.unidades[0] }; const ficha = async () => ok(await n.get(`${E}/contas/autonomo/${a.conta.id}`)).notasContestadas; assert.deepEqual(await ficha(), []);
  const m = await novaMissao({ ...onde, emHoras: -30, pessoas: [[a.conta, "finalizada", { notaPessoa: 2 }]] }), p = await M.Participacao.findOne({ where: { missaoId: m.id } });
  const c = await M.Contestacao.create({ tipo: "nota", contaId: a.conta.id, participacaoId: p.id, motivo: "Não fui eu", texto: "x", situacao: "analise" });
  assert.deepEqual((await ficha()).map((x) => [x.loja, x.motivo, x.estrelas, x.situacao]), [["Sol", "Não fui eu", 2, "analise"]]);
  ok(await n.post(`${E}/avaliacoes/${c.id}/decisao`, { aceita: true, resposta: "Retiramos a nota." })); assert.deepEqual((await ficha()).map((x) => [x.estrelas, x.situacao]), [[2, "aceita"]]);
});
test("encerrar pelo painel: diz o que falta, encerra na hora quando não falta nada, e repetir não quebra", async () => {
  const { n, conta } = await novaEquipe(), l = await novaEmpresa({ nome: "Sol" }), url = `${E}/empresas/${l.empresa.id}/encerramento/concluir`; nega(await n.post(url), 422, "sem-pedido"); nega(await n.post(`${E}/empresas/${NADA}/encerramento/concluir`), 404, "nao-existe");
  await l.empresa.update({ encerramentoPedidoEm: agora() }); const mov = await M.Movimento.create({ unidadeId: l.unidades[0].id, tipo: "recarga", centavos: 100, texto: "Pix", chave: randomUUID(), em: agora() });
  assert.ok(nega(await n.post(url), 422, "empresa-com-pendencia").pendencias.length); assert.equal((await l.empresa.reload()).situacao, "ativa");
  ok(await n.post(`${E}/empresas/${l.empresa.id}/devolucao`, { valor: mov.centavos / 100, comprovante: "E123" })); assert.equal((await l.empresa.reload()).situacao, "encerrada"); assert.equal(ok(await n.post(url)).situacao, "encerrada");
  const b = await novaEmpresa({ nome: "Lua" }); await b.empresa.update({ encerramentoPedidoEm: agora() }); assert.equal(ok(await n.post(`${E}/empresas/${b.empresa.id}/encerramento/concluir`)).situacao, "encerrada"); assert.equal((await M.Auditoria.findOne({ where: { acao: "empresa.concluir-encerramento" } })).contaId, conta.id);
});
test("contas excluídas: o código curto, e a busca por ele", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(); await trocarSessoesPorRegistros(a.conta.id); await a.conta.update({ excluidaEm: agora() }); const url = `${E}/registros-de-acesso`, curto = a.conta.id.slice(0, 8);
  assert.deepEqual(ok(await n.get(url)).itens.map((c) => [c.conta, c.codigo]), [[a.conta.id, curto]]); assert.equal(ok(await n.get(`${url}?busca=${curto.toUpperCase()}`)).total, 1); assert.equal(ok(await n.get(`${url}?busca=zzz`)).total, 0);
});
test("registro: cada linha em frase, a busca pela frase, quem fez com o nome, e a tela tem as mesmas frases", async () => {
  const { n, conta } = await novaEquipe(), outra = await novaEquipe(), l = await novaEmpresa({ nome: "Sol" }), grava = (acao, contaId = conta.id) => M.Auditoria.create({ contaId, acao, alvo: l.empresa.id, detalhe: {}, em: agora() }), url = `${E}/auditoria`;
  assert.deepEqual(ok(await n.get(`${url}/quem`)), { itens: [] }); await grava("recarga.confirmar"); await grava("empresa.bloquear"); await grava("acao.nova"); ok(await n.patch("/v1/conta/preferencias", { nome: "Sônia Prates" }));
  const r = ok(await n.get(url)); assert.deepEqual(r.itens.map((i) => i.frase), ["", ACOES_DA_EQUIPE["empresa.bloquear"], ACOES_DA_EQUIPE["recarga.confirmar"]]); assert.equal(r.itens[0].quem.nome, "Sônia Prates");
  assert.deepEqual(ok(await n.get(`${url}?busca=${q("confirmou a RECARGA sol")}`)).itens.map((i) => i.acao), ["recarga.confirmar"]); assert.equal(ok(await n.get(`${url}?busca=${q("nada disso")}`)).total, 0);
  assert.deepEqual(ok(await n.get(`${url}/quem`)).itens, [{ id: conta.id, email: conta.email, nome: "Sônia Prates" }]); assert.equal((await l.n.get(`${url}/quem`)).status, 401); assert.ok(outra);
});
test("configurações do admin: nome, avisos e foto da própria conta; a loja e o autônomo não chegam lá", async () => {
  const { n, conta } = await novaEquipe(), a = await novoAutonomo(), P = "/v1/conta/preferencias"; assert.deepEqual(ok(await n.get(`${E}/eu`)), { id: conta.id, email: conta.email, nome: "", dono: false, lidos: [], foto: "", fotoBase: null, fotoCorte: null });
  ok(await n.patch(P, { nome: "Rui", dinheiro: false, operacao: true, ocultar: true, vibrar: false })); assert.deepEqual([(await n.patch(P, { nome: " " })).status, (await n.patch(P, { nome: "x".repeat(61) })).status, (await n.patch(P, { meta: 3 })).status], [400, 400, 400]);
  assert.equal(ok(await n.post(`${P}/restaurar`)).nome, "Rui", "restaurar não apaga o nome"); assert.equal(ok(await n.get(P)).dinheiro, undefined);
  const f = ok(await n.put(`${E}/eu/foto`, FOTO)); assert.match(f.foto, /^\/v1\/equipe\/fotos\/.+\/512$/); assert.equal((await n.get(f.foto)).status, 200); assert.equal((await n.get(f.fotoBase.src)).status, 200); assert.equal((await a.n.get(f.foto)).status, 401);
  assert.equal((await (await novaEquipe()).n.get(f.fotoBase.src)).status, 404, "a foto inteira é só de quem enviou"); assert.equal(ok(await n.patch(`${E}/eu/foto`, { x: 0, y: 0, z: 2, r: 90 })).fotoCorte.z, 2);
  assert.equal(ok(await n.get(`${E}/eu`)).foto.length > 0, true); assert.equal((await n.delete(`${E}/eu/foto`)).status, 204); assert.equal(ok(await n.get(`${E}/eu`)).foto, ""); assert.equal((await a.n.get(`${E}/eu`)).status, 401);
});
test("com 3 ou 40 itens, as listas novas fazem o mesmo número de consultas", async () => {
  const eq = await novaEquipe(), listas = [`${E}/comunidade/fila?filtro=todos&limite=100`, `${E}/dicas?limite=100`, `${E}/turmas?limite=100`, `${E}/contas?area=autonomo&limite=100`], quantas = async () => { const r = []; for (const u of listas) r.push((await contarConsultas(async () => ok(await eq.n.get(u))))[1]); return r; };
  const encher = async (de, ate) => { for (let i = de; i < ate; i += 1) { const a = await novoAutonomo({ nome: `Pessoa ${i}` }); await perfil(a, `P${i}`); await item(a, "x"); await M.Dica.create({ contaId: a.conta.id, assunto: "", texto: "x", situacao: "analise" }); await novaTurma(eq); } };
  await encher(0, 3); const poucas = await quantas(); await encher(3, 40); assert.deepEqual(await quantas(), poucas);
});

// 27/12/2026: o sino do painel não tinha onde guardar o que já foi visto: abria com erro, e tudo voltava como novo.
test("sino da equipe: o que foi visto fica guardado, só para quem viu, e ninguém de fora marca", async () => {
  const eq = await novaEquipe(), outra = await novaEquipe(), a = await novoAutonomo(), ids = ["pix-para-fazer:2026-12-27T05:00:00.000Z", "faturas:2026-12-25"];
  assert.deepEqual(ok(await eq.n.get(`${E}/eu`)).lidos, []); for (let i = 0; i < 2; i += 1) assert.equal((await eq.n.post(`${E}/avisos/lidos`, { ids })).status, 204);
  assert.deepEqual(ok(await eq.n.get(`${E}/eu`)).lidos.toSorted(), ids.toSorted()); assert.deepEqual(ok(await outra.n.get(`${E}/eu`)).lidos, []);
  assert.equal((await eq.n.post(`${E}/avisos/lidos`, { ids: ["x".repeat(121)] })).status, 400); assert.ok([401, 403].includes((await a.n.post(`${E}/avisos/lidos`, { ids })).status));
});
