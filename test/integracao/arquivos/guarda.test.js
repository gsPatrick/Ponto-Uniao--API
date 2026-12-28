/** Limites e prazo de guarda dos arquivos, pela regra do painel, e a situação do armazenamento. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novoAutonomo, SENHA, subir, trocarRegras } from "../../apoio/index.js";
import { PDF } from "../../apoio/anexos.js";
import { ehDocumento } from "../../../src/features/arquivos/arquivos.constants.js";
import { prepararEnvio } from "../../../src/features/arquivos/arquivos.service.js";
import { ler } from "../../../src/providers/armazenamento/index.js";
import { limpar as limpeza } from "../../../src/features/tarefas/limpeza.service.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { adiantar } from "../../../src/utils/relogio.js";

const D = 864e5, HASH = await guardarSenha(SENHA), SAIR = { senha: SENHA, confirmacao: "excluir" }, MOTIVO = "Ofício 123 da Justiça";
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const por = async (x, papel) => { const { id, enviarPara } = await prepararEnvio(x.conta.id, papel); const r = await x.n.put(enviarPara, PDF); assert.equal(r.status, 200, JSON.stringify(r.corpo)); return id; };
const pessoa = async () => { const a = await novoAutonomo(); await a.conta.update({ senhaHash: HASH }); return { ...a, doc: await por(a, "doc:endereco"), carteira: await por(a, "carteira") }; };
const sair = async (a) => { const r = await a.n.post("/v1/conta/excluir", SAIR); assert.equal(r.status, 204, JSON.stringify(r.corpo)); };
const restam = async (id) => (await M.Arquivo.findAll({ where: { contaId: id } })).map((a) => a.id).toSorted();

test("com 0, os documentos saem na hora, como sempre", async () => {
  const a = await pessoa(); await sair(a); assert.deepEqual(await restam(a.conta.id), []);
});
test("com prazo, ficam pelo tempo do dia da saída; trocar a regra depois não mexe em quem já saiu", async () => {
  await trocarRegras({ GUARDA_DOCUMENTOS_MESES: 6 }); const a = await pessoa(); await sair(a);
  assert.deepEqual(await restam(a.conta.id), [a.doc, a.carteira].toSorted());
  await trocarRegras({ GUARDA_DOCUMENTOS_MESES: 0 }); const b = await pessoa(); await sair(b); assert.deepEqual(await restam(b.conta.id), []);
  adiantar(170 * D); await limpeza(); assert.equal((await restam(a.conta.id)).length, 2);
  adiantar(190 * D); await limpeza(); assert.deepEqual(await restam(a.conta.id), []);
  for (const id of [a.doc, a.carteira]) await assert.rejects(ler(id), { statusCode: 404 }, "o conteúdo também sai do armazenamento");
});
test("o guardado só abre para quem registrou o pedido oficial, e aparece na lista mesmo sem registro de acesso", async () => {
  await trocarRegras({ GUARDA_DOCUMENTOS_MESES: 12 }); const a = await pessoa(); await sair(a); await M.RegistroAcesso.destroy({ where: {} });
  const e = await novaEquipe(), abrir = (n) => n.get(`/v1/arquivos/${a.doc}/conteudo`);
  const antes = await abrir(e.n); assert.equal(antes.status, 422); assert.match(JSON.stringify(antes.corpo), /pede-motivo/);
  assert.deepEqual((await e.n.get("/v1/equipe/registros-de-acesso")).corpo.itens.map((x) => x.conta), [a.conta.id]);
  const r = (await e.n.post("/v1/equipe/registros-de-acesso", { conta: a.conta.id, motivo: MOTIVO })).corpo;
  assert.deepEqual(r.documentos.map((d) => d.id).toSorted(), [a.doc, a.carteira].toSorted()); assert.ok(r.documentos.every((d) => d.nome && /^\d{4}-\d\d-\d\d$/.test(d.ate)));
  assert.equal((await abrir(e.n)).status, 200); const outra = await novaEquipe(); assert.equal((await abrir(outra.n)).status, 422, "o pedido é de quem registrou");
});
test("empresa que encerra: contrato sem prazo com 0, e com dia de sair quando a regra manda", async () => {
  for (const meses of [0, 60]) {
    await limpar(); await trocarRegras({ GUARDA_CONTRATO_MESES: meses, GUARDA_DOCUMENTOS_MESES: 6 });
    const c = await novaEmpresa(); await c.conta.update({ senhaHash: HASH }); const contrato = await por(c, "doc:contrato-social"), proprio = await por(c, "doc:responsavel");
    const r = await c.n.post("/v1/empresa/encerramento", { senha: SENHA, confirmacao: "ENCERRAR" }); assert.equal(r.corpo.situacao, "encerrada", JSON.stringify(r.corpo));
    const [x, y] = await Promise.all([contrato, proprio].map((id) => M.Arquivo.findByPk(id)));
    assert.equal(!!x.guardarAte, meses > 0); assert.ok(y.guardarAte, "o documento da pessoa segue o prazo dela");
    adiantar(70 * 30.5 * D); await limpeza(); assert.equal(!!(await M.Arquivo.findByPk(contrato)), meses === 0); adiantar(0);
  }
});
test("tamanho e quantidade seguem a regra", async () => {
  await trocarRegras({ ARQUIVO_MB: 2, ANEXO_MB: 1, ANEXOS_POR_MENSAGEM: 1 }); const a = await novoAutonomo();
  const { enviarPara, maximoMb } = await prepararEnvio(a.conta.id, "doc:endereco"); assert.equal(maximoMb, 2);
  const grande = await a.n.put(enviarPara, Buffer.alloc(2 * 1024 * 1024 + 1, 1)); assert.equal(grande.status, 413); assert.match(JSON.stringify(grande.corpo), /passa de 2 MB/);
  const ids = []; for (let i = 0; i < 2; i++) { const p = (await a.n.post("/v1/suporte/anexos", { nome: "a.pdf" })).corpo; assert.equal(p.maximoMb, 1); await a.n.put(p.enviarPara, PDF); ids.push(p.id); }
  const m = await a.n.post("/v1/suporte/pedidos", { tipo: "suporte", assunto: "outro", texto: "Preciso de ajuda com isto.", anexos: ids }); assert.equal(m.status, 400); assert.match(JSON.stringify(m.corpo), /Envie até 1 anexo por mensagem/);
});
test("a política de privacidade diz o prazo da regra, e mudar pede novo aceite", async () => {
  const { n } = await novaEquipe(), ler = async () => (await n.get("/v1/config")).corpo.legal, antes = await ler();
  assert.match(JSON.stringify(antes), /apagamos as suas fotos, os seus documentos/); await trocarRegras({ GUARDA_DOCUMENTOS_MESES: 6, GUARDA_CONTRATO_MESES: 60 });
  const depois = JSON.stringify(await ler()); assert.match(depois, /ficam guardados por mais 6 meses/); assert.match(depois, /por mais 60 meses/); assert.notEqual(JSON.stringify(antes.versao), JSON.stringify((await ler()).versao));
});
test("armazenamento: só a equipe vê, sem dado da conta, e o teste funciona e fica no registro", async () => {
  const a = await novoAutonomo(), { n } = await novaEquipe(); await por(a, "doc:endereco");
  assert.equal((await a.n.get("/v1/equipe/armazenamento")).status, 401);
  const v = (await n.get("/v1/equipe/armazenamento")).corpo; assert.deepEqual([v.onde, v.quantos, v.guardados], ["servidor", 1, 0]); assert.ok(v.bytes > 0);
  const t = (await n.post("/v1/equipe/armazenamento/teste")).corpo; assert.equal(t.ok, true, t.texto); assert.equal(await M.Auditoria.count({ where: { acao: "armazenamento.testar" } }), 1); assert.equal(await M.Arquivo.count(), 1);
});
// 27/12/2026: o documento antigo, já trocado por outro, ainda ocupa espaço e não entrava na soma.
test("espaço: soma o trocado, separa por tipo e por mês, e o mês é o de Brasília", async () => {
  const a = await novoAutonomo(), { n } = await novaEquipe(), mb = 1e6, novo = (papel, tamanho, situacao = "pronto") => M.Arquivo.create({ contaId: a.conta.id, papel, mime: "image/jpeg", tamanho, situacao });
  await novo("doc:endereco", 3 * mb); await novo("doc:endereco", 2 * mb, "trocado"); await novo("doc:contrato-social", 4 * mb); await novo("anexo:1", mb); await novo("recarga:1", mb / 2); await novo("comunidade:1", mb / 4); await novo("foto", 10); await novo("selfie", 99 * mb, "esperando");
  const v = (await n.get("/v1/equipe/armazenamento")).corpo; assert.deepEqual([v.quantos, v.bytes, v.maior, v.trocados], [7, 10.75 * mb + 10, 4 * mb, 1]);
  assert.deepEqual(v.tipos.map((t) => [t.id, t.quantos, t.bytes]), [["documentos", 2, 5 * mb], ["contratos", 1, 4 * mb], ["anexos", 1, mb], ["comprovantes", 1, mb / 2], ["comunidade", 1, mb / 4], ["fotos", 1, 10]]);
  assert.equal(v.meses.length, 6); assert.deepEqual([v.meses.at(-1).quantos, v.meses.at(-1).bytes, v.meses[0].bytes], [7, v.bytes, 0]);
  const [ano, mes] = v.meses.at(-1).mes.split("-").map(Number), virada = new Date(Date.UTC(ano, mes - 1, 1, 2, 30)); // 23h30 do último dia do mês anterior, em Brasília
  await M.sequelize.query("UPDATE arquivos SET criado_em = :virada WHERE papel = 'anexo:1'", { replacements: { virada } }); const w = (await n.get("/v1/equipe/armazenamento")).corpo.meses; assert.deepEqual([w.at(-2).bytes, w.at(-1).quantos], [mb, 6]);
});
test("foto e anexo não são documento; o que prova quem é a pessoa é", () => {
  assert.deepEqual(["foto", "anexo:1", "logo:1", "comunidade:1"].filter(ehDocumento), []); assert.ok(["frente", "verso", "selfie", "carteira", "doc:x"].every(ehDocumento));
});
