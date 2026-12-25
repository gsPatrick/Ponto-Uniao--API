/** O R2 com um servidor falso: rápido, lento, caído e respondendo pela metade. Sem banco e sem internet. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { criarR2 } from "../../src/providers/armazenamento/r2.js";
import { CHAVES, criarS3Falso } from "../apoio/s3-falso.js";

let s3, r2;
const RAPIDO = { espera: 1000, pausas: [5, 10] };
before(async () => { s3 = await criarS3Falso(); r2 = criarR2({ ...CHAVES, R2_ENDPOINT: s3.endereco }, RAPIDO); });
after(async () => { r2.fechar(); await s3.fechar(); }); beforeEach(() => s3.zerar());
const bytes = randomBytes(200_000), codigo = (c) => (e) => { assert.equal(e.code, c); assert(!JSON.stringify([e.message, e.stack, { ...e }]).includes("segredo") && !e.message.includes("chave-de-teste")); return true; };

test("grava, lê igual, mostra tamanho e MD5, e apaga duas vezes sem reclamar", async () => {
  const id = randomUUID(); await r2.guardar(id, bytes); assert((await r2.ler(id)).equals(bytes)); assert.equal((await r2.ver(id)).tamanho, bytes.length);
  await r2.apagar(id); await r2.apagar(id); assert.equal(await r2.ver(id), null); await assert.rejects(r2.ler(id), codigo("sem-arquivo"));
});
test("a chave é só o id, e nenhum cabeçalho de checksum que o R2 não documenta vai junto", async () => {
  const id = randomUUID(); await r2.guardar(id, bytes); const [p] = s3.pedidos;
  assert.deepEqual([p.metodo, p.bucket, p.id], ["PUT", "teste", id]); assert.deepEqual(Object.keys(p.cabecalhos).filter((c) => /checksum|acl|meta-|trailer/.test(c)), []);
});
test("caiu, ficou lento, cortou no meio ou respondeu 500 ou 429: tenta de novo e dá certo", async () => {
  for (const falha of ["caido", "lento", "metade", "metade-e-para", { status: 500, codigo: "InternalError" }, { status: 503, codigo: "SlowDown" }, { status: 429, codigo: "TooManyRequests" }]) {
    s3.zerar(); const id = randomUUID(); await r2.guardar(id, bytes); s3.falhar(falha, 2); assert((await r2.ler(id)).equals(bytes), String(falha)); assert.equal(s3.pedidos.length, 4);
  }
});
test("gravou e a resposta se perdeu: repetir não estraga", async () => {
  const id = randomUUID(); s3.falhar("gravou-e-caiu"); await r2.guardar(id, bytes); assert.equal(s3.pedidos.length, 2); assert(s3.objetos.get(id).equals(bytes));
});
test("continua fora: desiste depois de três vezes, em pouco tempo", async () => {
  s3.cair(true); await assert.rejects(r2.guardar(randomUUID(), bytes), (e) => e.code !== "sem-arquivo"); assert.equal(s3.pedidos.length, 3);
  s3.zerar(); s3.falhar("lento", 9); const inicio = Date.now(); await assert.rejects(r2.ler(randomUUID()), codigo("demorou")); assert.equal(s3.pedidos.length, 3); assert(Date.now() - inicio < 9000);
  s3.zerar(); const id = randomUUID(); await r2.guardar(id, bytes); s3.falhar("metade", 9); await assert.rejects(r2.ler(id), "nunca devolve metade");
});
test("chave errada ou bucket que não existe não se repete, e o segredo não aparece no erro", async () => {
  s3.falhar({ status: 403, codigo: "InvalidAccessKeyId" }); await assert.rejects(r2.ler(randomUUID()), codigo("InvalidAccessKeyId")); assert.equal(s3.pedidos.length, 1);
  const outro = criarR2({ ...CHAVES, R2_BUCKET_NAME: "outro", R2_ENDPOINT: s3.endereco }, RAPIDO); await assert.rejects(outro.ler(randomUUID()), codigo("NoSuchBucket")); outro.fechar();
});

const subirCom = (extra) => spawnSync(process.execPath, ["-e", "import('./src/config/env.js').then(() => console.log('subiu'))"], { cwd: new URL("../../", import.meta.url), encoding: "utf8", env: { ...process.env, ...Object.fromEntries(Object.keys(CHAVES).map((c) => [c, ""])), R2_ENDPOINT: "", ...extra } });
const PRODUCAO = { NODE_ENV: "production", EMAIL_MODO: "smtp", SMTP_HOST: "localhost", EMAIL_REMETENTE: "x@loja.com.br", PAGAMENTOS_MODO: "manual", CHAVES_DOMINIO: "loja.com.br", DATABASE_URL: "postgres://localhost/nada_test", CHAVE_DADOS: Buffer.alloc(32, 1).toString("base64"), CHAVE_BUSCA: Buffer.alloc(32, 2).toString("base64"), VAPID_PUBLICA: "", VAPID_PRIVADA: "" };
test("produção com r2 e sem as variáveis não sobe, e diz quais faltam", () => {
  const r = subirCom({ ...PRODUCAO, ARQUIVOS_MODO: "r2", R2_BUCKET_NAME: "meu-bucket" }); assert.equal(r.status, 1);
  for (const n of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]) assert.match(r.stderr, new RegExp(`${n}: obrigatório com ARQUIVOS_MODO=r2`)); assert.doesNotMatch(r.stderr, /R2_BUCKET_NAME/);
  const certo = subirCom({ ...PRODUCAO, ...CHAVES, ARQUIVOS_MODO: "r2" }); assert.equal(certo.status, 0, certo.stderr); assert.match(certo.stdout, /subiu/);
  assert.match(subirCom({ ...PRODUCAO, ...CHAVES, ARQUIVOS_MODO: "r2", R2_ENDPOINT: "http://127.0.0.1:9" }).stderr, /produção exige https/);
  const ruim = subirCom({ ...PRODUCAO, ...CHAVES, ARQUIVOS_MODO: "r2", R2_ACCOUNT_ID: "segredo-colado-errado" }); assert.equal(ruim.status, 1); assert.doesNotMatch(ruim.stderr, /segredo/);
});
test("teste nunca aponta para o R2 de verdade", () => { const r = subirCom({ ...CHAVES, NODE_ENV: "test", ARQUIVOS_MODO: "r2" }); assert.equal(r.status, 1); assert.match(r.stderr, /teste nunca fala/); });
