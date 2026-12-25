/** A API inteira guardando no R2 (servidor falso): documento, foto, anexo, queda, limpeza, mudança da pasta local e o teste de configuração. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { CHAVES, criarS3Falso } from "../../apoio/s3-falso.js";

const s3 = await criarS3Falso(), pasta = mkdtempSync(join(tmpdir(), "ponto-r2-"));
Object.assign(process.env, CHAVES, { NODE_ENV: "test", ARQUIVOS_MODO: "r2", R2_ENDPOINT: s3.endereco, ARQUIVOS_PASTA: pasta, LOG_NIVEL: "silent" });
const { SENHA, descer, limpar, modelos: M, novoAutonomo, subir } = await import("../../apoio/index.js");
const { anexar, FOTO, PDF, PEDIDO } = await import("../../apoio/anexos.js");
const { apagar, guardar, ler } = await import("../../../src/providers/armazenamento/index.js");
const { criarLocal } = await import("../../../src/providers/armazenamento/local.js");
const { limpar: limpeza } = await import("../../../src/features/tarefas/limpeza.service.js");
const { cifrar, guardarSenha } = await import("../../../src/utils/cripto.js");
const { adiantar } = await import("../../../src/utils/relogio.js");

before(subir); after(async () => { await descer(); await s3.fechar(); rmSync(pasta, { recursive: true, force: true }); });
beforeEach(async () => { await limpar(); await M.sequelize.query("DELETE FROM arquivos_apagar"); s3.zerar(); });
const rodar = (arquivo, extra = {}) => new Promise((pronto) => { const p = spawn(process.execPath, [arquivo], { cwd: new URL("../../../", import.meta.url), env: { ...process.env, ...extra } }); let saida = ""; for (const x of [p.stdout, p.stderr]) x.on("data", (t) => { saida += t; }); p.on("close", (codigo) => pronto({ codigo, saida })); });

test("anexo, documento e foto vão para o R2 cifrados, só com o id, e voltam iguais", async () => {
  const p = await novoAutonomo({ nome: "Marina Alves" }); const id = await anexar(p.n, PDF, "extrato da Marina.pdf"); assert.equal((await p.n.put("/v1/conta/foto", FOTO)).status, 200);
  assert((await p.n.get(`/v1/suporte/anexos/${id}`)).corpo.equals(PDF)); const foto = (await p.n.get("/v1/autonomo")).corpo.foto; if (foto) assert.equal((await p.n.get(foto)).status, 200);
  assert.equal(s3.objetos.size, 6); const pedidos = JSON.stringify(s3.pedidos); assert.doesNotMatch(pedidos, /Marina|extrato|\.pdf/); assert([...s3.objetos.keys()].every((k) => /^[0-9a-f-]{36}$/.test(k))); assert(!s3.objetos.get(id).includes("%PDF"));
  assert.equal((await p.n.delete("/v1/conta/foto")).status, 204); assert.deepEqual([...s3.objetos.keys()], [id]);
});
test("R2 fora do ar: 502 com frase simples, nada aponta para arquivo que não existe, e enviar de novo funciona", async () => {
  const p = await novoAutonomo(); const { id, enviarPara } = (await p.n.post("/v1/suporte/anexos", { nome: "a.pdf" })).corpo; s3.cair(true); const r = await p.n.put(enviarPara, PDF);
  assert.deepEqual([r.status, r.corpo], [502, { error: "fora-do-ar", message: "Não conseguimos guardar o arquivo agora. Tente de novo em instantes." }]); assert.equal((await M.Arquivo.findByPk(id)).situacao, "esperando");
  assert.equal((await p.n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [id] })).status, 422); assert.equal((await p.n.put("/v1/conta/foto", FOTO)).status, 502); assert.equal(await M.Arquivo.count({ where: { papel: "foto" } }), 0);
  s3.cair(false); assert.equal((await p.n.put(enviarPara, PDF)).status, 200); assert.equal((await p.n.post("/v1/suporte/pedidos", { ...PEDIDO, anexos: [id] })).status, 201);
  s3.cair(true); const ver = await p.n.get(`/v1/suporte/anexos/${id}`); assert.deepEqual([ver.status, ver.corpo.error], [502, "fora-do-ar"]); assert.doesNotMatch(JSON.stringify(ver.corpo), /127\.0|chave|teste/);
});
test("o arquivo sumiu do R2: 404, e não erro interno", async () => { const p = await novoAutonomo(); const id = await anexar(p.n, PDF); s3.objetos.clear(); assert.equal((await p.n.get(`/v1/suporte/anexos/${id}`)).status, 404); });
test("conta excluída com o R2 fora do ar: a exclusão vale, e a limpeza tira os arquivos depois", async () => {
  const p = await novoAutonomo(); await p.conta.update({ senhaHash: await guardarSenha(SENHA) }); await anexar(p.n, PDF); await p.n.put("/v1/conta/foto", FOTO); assert.equal(s3.objetos.size, 6);
  s3.cair(true); assert.equal((await p.n.post("/v1/conta/excluir", { senha: SENHA, confirmacao: "EXCLUIR" })).status, 204); s3.cair(false); assert.equal(s3.objetos.size, 6, "ainda lá");
  adiantar(2 * 36e5); s3.cair(true); await assert.rejects(limpeza()); s3.cair(false); assert.equal(s3.objetos.size, 6); await limpeza(); assert.equal(s3.objetos.size, 0); assert.equal((await M.sequelize.query("SELECT count(*)::int AS n FROM arquivos_apagar"))[0][0].n, 0);
});
test("a limpeza só apaga o que este banco anotou: arquivo desconhecido no bucket fica", async () => { const id = randomUUID(); await guardar(id, PDF); adiantar(48 * 36e5); await limpeza(); assert((await ler(id)).equals(PDF)); await apagar(id); });

test("mudar da pasta local: para, continua, confere, pula o que já foi e não apaga o original", async () => {
  const { conta } = await novoAutonomo(), local = criarLocal(pasta); const ids = [];
  for (let i = 0; i < 25; i++) { const a = await M.Arquivo.create({ contaId: conta.id, papel: `doc:${i}`, mime: "application/pdf", situacao: "pronto" }); await local.guardar(a.id, cifrar(PDF)); ids.push(a.id); }
  const semDono = randomUUID(); await local.guardar(semDono, cifrar(PDF)); await local.guardar(ids[0], cifrar(PDF)); s3.objetos.set(ids[1], Buffer.from("cópia que parou no meio"));
  s3.falhar({ status: 403, codigo: "AccessDenied" }, 9); const um = await rodar("scripts/mudar-para-r2.js"); assert.equal(um.codigo, 1, um.saida); assert.match(um.saida, /AccessDenied/); assert.doesNotMatch(um.saida, /segredo|chave-de-teste/);
  const dois = await rodar("scripts/mudar-para-r2.js"); assert.equal(dois.codigo, 0, dois.saida); assert.match(dois.saida, /já estavam lá/); assert.equal(s3.objetos.size, 25, "o que não tem dono não vai");
  for (const id of ids) { assert((await ler(id)).equals(PDF)); assert(await local.ler(id), "o original fica"); }
  const tres = await rodar("scripts/mudar-para-r2.js"); assert.match(tres.saida, /já estavam lá: 25/); await local.apagar(ids[3]); s3.objetos.delete(ids[3]); const quatro = await rodar("scripts/mudar-para-r2.js"); assert.equal(quatro.codigo, 1); assert.match(quatro.saida, /1 estão no banco e em nenhum/);
});
test("arquivos:teste diz o que está errado, sem mostrar segredo", async () => {
  const certo = await rodar("scripts/testar-arquivos.js"); assert.equal(certo.codigo, 0, certo.saida); assert.match(certo.saida, /Gravou\.\nLeu, .*\nApagou\./); assert.equal(s3.objetos.size, 0);
  const saidas = [certo.saida]; const conferir = async (extra, espera) => { const r = await rodar("scripts/testar-arquivos.js", extra); assert.equal(r.codigo, 1); assert.match(r.saida, espera); saidas.push(r.saida); };
  await conferir({ ARQUIVOS_MODO: "local", R2_BUCKET_NAME: "", R2_ACCOUNT_ID: "" }, /Falta preencher no \.env: R2_ACCOUNT_ID, R2_BUCKET_NAME/); await conferir({ R2_BUCKET_NAME: "outro" }, /O bucket não existe/);
  s3.falhar({ status: 403, codigo: "SignatureDoesNotMatch" }); await conferir({}, /Copie R2_SECRET_ACCESS_KEY de novo/); s3.falhar({ status: 403, codigo: "AccessDenied" }); await conferir({}, /Object Read & Write/); for (const s of saidas) assert.doesNotMatch(s, /segredo-que|chave-de-teste|127\.0/);
});
