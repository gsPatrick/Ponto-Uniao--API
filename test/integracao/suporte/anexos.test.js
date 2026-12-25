/** Anexos do suporte, da escolha até a cópia dos dados e a exclusão. Banco real e armazenamento local. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { sequelize } from "../../../src/config/database.js";
import { limpar as limpeza } from "../../../src/features/tarefas/limpeza.service.js";
import { ler } from "../../../src/providers/armazenamento/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { SENHA, contarConsultas, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novoAutonomo, novoGestor, subir } from "../../apoio/index.js";
import { anexar, FOTO, PDF, PEDIDO } from "../../apoio/anexos.js";

before(subir); after(descer); beforeEach(limpar);
const HASH = await guardarSenha(SENHA), EXCLUIR = { senha: SENHA, confirmacao: "EXCLUIR" };
const comSenha = async (x) => { await x.conta.update({ senhaHash: HASH }); return x; };
const abrir = async (n, corpo = PEDIDO) => { const r = await n.post("/v1/suporte/pedidos", corpo); assert.equal(r.status, 201, JSON.stringify(r.corpo)); return r.corpo; };
const falar = (n, id, corpo) => n.post(`/v1/suporte/pedidos/${id}/mensagens`, corpo);

test("pedido com anexos, mensagem só com anexo, resposta da equipe com PDF, e todos abrem", async () => {
  const [p, equipe] = [await novoAutonomo(), await novaEquipe()];
  const [a, b] = [await anexar(p.n, FOTO, "comprovante.png"), await anexar(p.n, PDF, "extrato.pdf")];
  const ped = await abrir(p.n, { ...PEDIDO, anexos: [b, a] });
  assert.deepEqual(ped.anexos.map((x) => [x.id, x.tipo, x.nome]), [[b, "pdf", "extrato.pdf"], [a, "imagem", "comprovante.jpg"]], "na ordem da pessoa"); assert.equal(ped.anexos[0].tamanho, PDF.length);
  const c = await anexar(p.n); const r = await falar(p.n, ped.id, { anexos: [c] }); assert.equal(r.status, 201); assert.deepEqual([r.corpo.conversa[0].texto, r.corpo.conversa[0].tipo, r.corpo.conversa[0].anexos.length], ["", "anexos", 1]);
  assert.equal((await M.Arquivo.count({ where: { situacao: "pronto" } })), 3, "anexo novo não apaga o anterior");
  const d = await anexar(equipe.n, PDF, "recibo.pdf", "/v1/equipe"); const e = (await equipe.n.post(`/v1/equipe/pedidos/${ped.id}/mensagens`, { texto: "Segue o recibo.", anexos: [d] })).corpo;
  assert.equal(e.conversa[1].anexos[0].endereco, `/v1/equipe/anexos/${d}`); assert.equal(e.anexos.length, 2);
  const minha = (await p.n.get("/v1/suporte/pedidos")).corpo.itens[0]; for (const x of [...minha.anexos, ...minha.conversa.flatMap((m) => m.anexos)]) assert.equal((await p.n.get(x.endereco)).status, 200, x.nome);
  assert((await p.n.get(minha.conversa[1].anexos[0].endereco)).corpo.equals(PDF)); for (const id of [a, b, c, d]) assert.equal((await equipe.n.get(`/v1/equipe/anexos/${id}`)).status, 200);
  assert.equal(await M.Auditoria.count({ where: { acao: "anexo.abrir", contaId: equipe.conta.id, alvo: ped.id } }), 4);
  assert(!("anexos" in (await falar(p.n, ped.id, { texto: "Obrigada" })).corpo.conversa.at(-1)));
});
test("a foto pequena é pequena, e o PDF continua inteiro", async () => {
  const { n } = await novoAutonomo(); const id = await anexar(n); const mini = await n.get(`/v1/suporte/anexos/${id}?mini=sim`); const m = await sharp(mini.corpo).metadata(); assert.deepEqual([m.width, m.height], [320, 213]);
  const pdf = await anexar(n, PDF, "a.pdf"); assert((await n.get(`/v1/suporte/anexos/${pdf}?mini=sim`)).corpo.equals(PDF));
});
test("o que é recusado: vazio, seis anexos, repetido, que não chegou, já usado e passou do dia", async () => {
  const { n, conta } = await novoAutonomo(); const { id } = await abrir(n); const ids = []; for (let i = 0; i < 6; i++) ids.push(await anexar(n));
  for (const corpo of [{}, { texto: "  " }, { texto: "", anexos: [] }, { anexos: ids }, { anexos: [ids[0], ids[0]] }, { anexos: ["x"] }]) assert.equal((await falar(n, id, corpo)).status, 400, JSON.stringify(corpo));
  const falta = (await n.post("/v1/suporte/anexos", { nome: "a.pdf" })).corpo.id; assert.equal((await falar(n, id, { texto: "oi", anexos: [ids[0], falta] })).corpo.error, "anexo-nao-chegou"); assert.equal(await M.Mensagem.count(), 0, "a mensagem não vai pela metade");
  assert.equal((await falar(n, id, { anexos: ids.slice(0, 5) })).status, 201); assert.equal((await falar(n, id, { anexos: [ids[0]] })).corpo.error, "anexo-nao-chegou"); assert.equal((await n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [ids[1]] })).status, 422); assert.equal(await M.Pedido.count(), 1);
  await sequelize.query("UPDATE limites SET quantos = 30 WHERE chave = :c", { replacements: { c: `anexos:${conta.id}` } }); assert.equal((await n.post("/v1/suporte/anexos", { nome: "a.pdf" })).status, 429); assert.equal((await falar(n, id, { texto: "Ainda dá para escrever" })).status, 201);
});
test("tirar antes de enviar some de vez; depois de enviado, fica na conversa", async () => {
  const { n } = await novoAutonomo(); const [a, b] = [await anexar(n), await anexar(n)]; assert.equal((await n.delete(`/v1/suporte/anexos/${a}`)).status, 204); await assert.rejects(ler(a)); assert.equal((await n.delete(`/v1/suporte/anexos/${a}`)).status, 404);
  await abrir(n, { ...PEDIDO, anexos: [b] }); assert.equal((await n.delete(`/v1/suporte/anexos/${b}`)).status, 404); assert(await ler(b));
});
test("limpeza: o que ninguém enviou sai em um dia, e o da conversa fica", async () => {
  const { n } = await novoAutonomo(); const [solto, novo, enviado] = [await anexar(n), await anexar(n), await anexar(n)]; const esperando = (await n.post("/v1/suporte/anexos", { nome: "a.pdf" })).corpo.id; await abrir(n, { ...PEDIDO, anexos: [enviado] });
  await sequelize.query("UPDATE arquivos SET atualizado_em = now() - interval '2 days' WHERE id IN (:ids)", { replacements: { ids: [solto, enviado, esperando] } }); await limpeza(); await limpeza();
  assert.deepEqual((await M.Arquivo.findAll()).map((a) => a.id).sort(), [novo, enviado].sort()); await assert.rejects(ler(solto)); assert(await ler(enviado));
});
test("centenas de anexos: a mesma quantidade de consultas para 1 ou 100 pedidos", async () => {
  const { n, conta } = await novoAutonomo(); const equipe = await novaEquipe();
  const ps = await M.Pedido.bulkCreate(Array.from({ length: 120 }, () => ({ contaId: conta.id, grupo: "suporte", onde: "", dados: {}, ...PEDIDO, situacao: "enviado" }))), ms = await M.Mensagem.bulkCreate(ps.map((p) => ({ pedidoId: p.id, de: "voce", texto: "", tipo: "anexos" })));
  const as = await M.Arquivo.bulkCreate(ps.flatMap((_, i) => [0, 1, 2].map((k) => ({ contaId: conta.id, papel: `anexo:${i}-${k}`, mime: "image/jpeg", tamanho: 9, situacao: "pronto" })))); await M.Anexo.bulkCreate(as.map((a, i) => ({ arquivoId: a.id, pedidoId: ps[(i / 3) | 0].id, mensagemId: i % 3 ? ms[(i / 3) | 0].id : null, nome: "a.jpg", ordem: i })));
  const contar = async (fn) => (await contarConsultas(fn))[1];
  for (const [quem, url] of [[n, "/v1/suporte/pedidos"], [equipe.n, "/v1/equipe/pedidos"]]) assert.equal(await contar(() => quem.get(`${url}?limite=1`)), await contar(() => quem.get(`${url}?limite=100`)));
  const r = (await n.get("/v1/suporte/pedidos?limite=100")).corpo.itens; assert(r.every((p) => p.anexos.length === 1 && p.conversa[0].anexos.length === 2));
});
test("a cópia dos dados traz os anexos, com o endereço que abre", async () => {
  const p = await novoAutonomo(); const id = await anexar(p.n, PDF, "extrato.pdf"); await abrir(p.n, { ...PEDIDO, anexos: [id] }); const copia = (await p.n.get("/v1/lgpd/copia")).corpo;
  const [x] = copia.configuracoes.chamados[0].anexos; assert.deepEqual([x.nome, x.tamanho], ["extrato.pdf", PDF.length]); assert((await p.n.get(x.endereco)).corpo.equals(PDF));
});
test("excluir a conta leva os anexos da pessoa, os que não foram enviados e os da equipe naquela conversa", async () => {
  const [p, outro, equipe] = [await comSenha(await novoAutonomo()), await novoAutonomo(), await novaEquipe()]; const [a, solto, alheio] = [await anexar(p.n), await anexar(p.n), await anexar(outro.n)];
  const { id } = await abrir(p.n, { ...PEDIDO, anexos: [a] }); await abrir(outro.n, { ...PEDIDO, anexos: [alheio] }); const daEquipe = await anexar(equipe.n, PDF, "r.pdf", "/v1/equipe"); await equipe.n.post(`/v1/equipe/pedidos/${id}/mensagens`, { anexos: [daEquipe] });
  assert.equal((await p.n.post("/v1/conta/excluir", EXCLUIR)).status, 204); for (const x of [a, solto, daEquipe]) { await assert.rejects(ler(x)); assert.equal((await equipe.n.get(`/v1/equipe/anexos/${x}`)).status, 404); }
  assert(await ler(alheio)); assert.equal(await M.Anexo.count(), 1);
});
test("gestor que sai: a conversa da empresa guarda o anexo dele, o pedido sobre os dados não", async () => {
  const loja = await comSenha(await novaEmpresa()), outro = await novoGestor(loja.empresa, "dono"); const [a, b, solto] = [await anexar(loja.n), await anexar(loja.n), await anexar(loja.n)];
  await abrir(loja.n, { ...PEDIDO, anexos: [a] }); const lgpd = (await loja.n.post("/v1/lgpd/pedidos", { tipo: "acesso" })).corpo.id; assert.equal((await falar(loja.n, lgpd, { anexos: [b] })).status, 201);
  assert.equal((await outro.n.get(`/v1/suporte/anexos/${b}`)).status, 200, "os Responsáveis dividem os pedidos sobre os dados");
  assert.equal((await loja.n.post("/v1/conta/excluir", EXCLUIR)).status, 204); assert.equal((await outro.n.get(`/v1/suporte/anexos/${a}`)).status, 200); for (const x of [b, solto]) await assert.rejects(ler(x));
  await outro.conta.update({ senhaHash: HASH }); const r = await outro.n.post("/v1/empresa/encerramento", { senha: SENHA, confirmacao: "ENCERRAR" }); if (r.status < 300) await assert.rejects(ler(a), "a empresa encerrou"); else assert.fail(JSON.stringify(r.corpo));
});
