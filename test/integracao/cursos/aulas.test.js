/** Cursos com aulas: o vídeo chega em pedaços, toca aos trechos, só quem faz o curso abre, e o curso só conta com todas as aulas. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { PARTE } from "../../../src/features/cursos/aulas-arquivos.service.js";
import { limpar as limpeza } from "../../../src/features/tarefas/limpeza.service.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { PDF } from "../../apoio/anexos.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novoAutonomo, subir, trocarConteudo, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const E = "/v1/equipe/cursos", DIA = 864e5;
const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.corpo ?? "").slice(0, 300)); return r.corpo; };
const filme = (tamanho) => { const b = randomBytes(tamanho); b.write("ftypisom", 4, "latin1"); return b; };
async function enviar(n, bytes) {
  const e = ok(await n.post(`${E}/videos`, { tamanho: bytes.length }), 201);
  for (let i = 0; i < e.partes; i++) ok(await n.put(`${E}/videos/${e.id}/partes/${i}`, bytes.subarray(i * e.parteBytes, (i + 1) * e.parteBytes)), 204);
  ok(await n.post(`${E}/videos/${e.id}/concluir`, {}));
  return e.id;
}
const comAulas = (n, lessons, id = "seguranca") => trocarConteudo(n, "cursos", (l) => l.map((c) => (c.id === id ? { ...c, lessons } : c)));
const LER = { id: "ler", type: "leitura", title: "Antes de começar", text: "Primeiro parágrafo.\n\nSegundo parágrafo." };

test("vídeo de três pedaços: chega inteiro, toca aos trechos e só abre depois de salvo", async () => {
  const { n } = await novaEquipe(), p = await novoAutonomo(), loja = await novaEmpresa(), bytes = filme(PARTE * 2 + 1234), id = await enviar(n, bytes), dele = `/v1/cursos/arquivos/${id}`;
  assert.equal((await p.n.get(dele)).status, 404, "antes de salvar, só a equipe abre"); assert.equal((await n.get(`${E}/arquivos/${id}`)).status, 200);
  ok(await comAulas(n, [LER, { id: "filme", type: "video", title: "O filme", file: id, seconds: 90 }]));
  const { pedacos, abrirArquivo } = await import("../../../src/features/cursos/aulas-arquivos.service.js"), a = await abrirArquivo(id);
  const ler = async (de, ate) => { const l = []; for await (const x of pedacos(a.partes, de, ate)) l.push(x); return Buffer.concat(l); };
  assert.ok((await ler(0, bytes.length - 1)).equals(bytes)); assert.ok((await ler(PARTE - 5, PARTE + 5)).equals(bytes.subarray(PARTE - 5, PARTE + 6)), "o trecho atravessa dois pedaços"); assert.ok((await ler(bytes.length - 3, bytes.length - 1)).equals(bytes.subarray(-3)));
  assert.equal((await p.n.get(dele)).status, 200); assert.equal((await loja.n.get(dele)).status, 401); assert.equal((await navegador().get(dele)).status, 401);
});
test("o trecho pedido vem com 206, o tamanho certo e o lugar dele no vídeo; fora do vídeo, 416", async () => {
  const { n } = await novaEquipe(), bytes = filme(PARTE + 100), id = await enviar(n, bytes), pedir = (range) => n.get(`${E}/arquivos/${id}`, { range });
  for (const [range, status, lugar] of [["bytes=0-1", 206, `bytes 0-1/${bytes.length}`], [`bytes=${PARTE - 2}-${PARTE + 1}`, 206, `bytes ${PARTE - 2}-${PARTE + 1}/${bytes.length}`], ["bytes=-50", 206, `bytes ${bytes.length - 50}-${bytes.length - 1}/${bytes.length}`], [`bytes=${bytes.length}-`, 416, `bytes */${bytes.length}`]]) {
    const r = await pedir(range); assert.equal(r.status, status, range); assert.equal(r.cabecalhos.get("content-range"), lugar);
  }
});
test("o que não é vídeo, pedaço incompleto, vídeo grande demais e quem não é da equipe ficam de fora", async () => {
  const { n } = await novaEquipe(), p = await novoAutonomo();
  assert.equal((await p.n.post(`${E}/videos`, { tamanho: 10 })).status, 401);
  assert.equal((await n.post(`${E}/videos`, { tamanho: 301 * 2 ** 20 })).status, 413); await trocarRegras({ CURSO_VIDEO_MB: 20 }); assert.equal((await n.post(`${E}/videos`, { tamanho: 21 * 2 ** 20 })).status, 413);
  const e = ok(await n.post(`${E}/videos`, { tamanho: 5000 }), 201), parte = `${E}/videos/${e.id}/partes`;
  assert.equal((await n.put(`${parte}/0`, randomBytes(5000))).status, 400, "não começa como vídeo"); assert.equal((await n.put(`${parte}/0`, filme(4000))).status, 400, "faltou um pedaço"); assert.equal((await n.put(`${parte}/1`, filme(5000))).status, 400);
  assert.equal((await n.post(`${E}/videos/${e.id}/concluir`, {})).status, 400, "nada chegou");
  ok(await n.put(`${parte}/0`, filme(5000)), 204); ok(await n.put(`${parte}/0`, filme(5000)), 204); assert.equal(await M.ArquivoParte.count(), 1, "repetir troca, e não duplica");
  ok(await n.post(`${E}/videos/${e.id}/concluir`, {})); ok(await n.post(`${E}/videos/${e.id}/concluir`, {}));
});
test("o curso só conta com todas as aulas, e aula nova não volta a cobrar quem já concluiu", async () => {
  const { n } = await novaEquipe(), p = await novoAutonomo(), DOIS = { ...LER, id: "dois", title: "Depois" };
  ok(await comAulas(n, [LER, DOIS]));
  const curso = ok(await p.n.get("/v1/cursos/seguranca")); assert.equal(curso.curso.lessons[0].text, LER.text); assert.deepEqual(curso.aulasFeitas, []);
  const r = await p.n.post("/v1/cursos/seguranca/concluir", {}); assert.equal(r.corpo.error, "faltam-aulas"); assert.match(r.corpo.message, /Faltam 2 aulas/);
  ok(await p.n.post("/v1/cursos/seguranca/aulas/ler/concluir", {})); assert.deepEqual(ok(await p.n.post("/v1/cursos/seguranca/aulas/ler/concluir", {})).aulasFeitas, ["ler"]);
  assert.equal((await p.n.post("/v1/cursos/seguranca/aulas/nao-tem/concluir", {})).status, 404); assert.match((await p.n.post("/v1/cursos/seguranca/concluir", {})).corpo.message, /Falta uma aula/);
  assert.deepEqual(ok(await p.n.get("/v1/cursos")).itens.find((c) => c.id === "seguranca").aulasFeitas, ["ler"]);
  ok(await p.n.post("/v1/cursos/seguranca/aulas/dois/concluir", {})); ok(await p.n.post("/v1/cursos/seguranca/concluir", {}));
  ok(await comAulas(n, [LER, DOIS, { ...LER, id: "tres", title: "Nova" }])); ok(await p.n.post("/v1/cursos/seguranca/concluir", {})); assert.equal(ok(await p.n.get("/v1/cursos/seguranca")).feito, true);
});
test("/v1/config, que é pública, leva o nome das aulas e nunca o texto nem o código do arquivo", async () => {
  const { n } = await novaEquipe(), id = await enviar(n, filme(500)); ok(await comAulas(n, [LER, { id: "filme", type: "video", title: "O filme", file: id }]));
  const tudo = JSON.stringify(ok(await navegador().get("/v1/config")).cursos); assert.ok(tudo.includes("Antes de começar")); assert.ok(!tudo.includes("Primeiro parágrafo")); assert.ok(!tudo.includes(id));
});
test("aula incompleta, arquivo de outro tipo e taxa escrita à mão não salvam; PDF salva", async () => {
  const { n } = await novaEquipe(), video = await enviar(n, filme(500)), lugar = ok(await n.post(`${E}/arquivos`, {}), 201); ok(await n.put(lugar.enviarPara, PDF));
  for (const aula of [{ id: "a", type: "video", title: "Sem vídeo" }, { id: "a", type: "leitura", title: "Sem texto" }, { id: "a", type: "arquivo", title: "Vídeo no lugar do PDF", file: video }, { ...LER, text: "A taxa da empresa é de 10%." }]) assert.equal((await comAulas(n, [aula])).status, 400, aula.title);
  ok(await comAulas(n, [{ id: "a", type: "arquivo", title: "Cartilha", file: lugar.id, name: "cartilha.pdf" }]));
  const p = await novoAutonomo(), r = await p.n.get(`/v1/cursos/arquivos/${lugar.id}`); assert.equal(r.status, 200); assert.equal(r.cabecalhos.get("content-type"), "application/pdf"); assert.equal(r.cabecalhos.get("content-security-policy"), null, "o leitor de PDF não abre com o CSP fechado");
});
test("limpeza: o que ninguém salvou sai em um dia; o tirado do curso espera trinta e dá para voltar atrás", async () => {
  const { n } = await novaEquipe(), solto = await enviar(n, filme(500)), usado = await enviar(n, filme(600)), tem = async (id) => (await M.Arquivo.count({ where: { id } })) === 1;
  ok(await comAulas(n, [{ id: "filme", type: "video", title: "O filme", file: usado }]));
  adiantar(2 * DIA); await limpeza(); assert.equal(await tem(solto), false); assert.equal(await tem(usado), true);
  ok(await comAulas(n, [LER]));
  adiantar(20 * DIA); await limpeza(); assert.equal(await tem(usado), true); adiantar(20 * DIA); await limpeza(); assert.equal(await tem(usado), false);
  assert.equal(await M.ArquivoParte.count(), 0); assert.equal((await comAulas(n, [{ id: "filme", type: "video", title: "O filme", file: usado }])).status, 400, "voltar a usar o que já saiu é recusado");
});
