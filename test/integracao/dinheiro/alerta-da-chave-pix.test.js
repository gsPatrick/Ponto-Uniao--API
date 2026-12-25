/** O que a equipe vê e responde quando a chave Pix mudou: lista, filtro, contador, ficha, planilha, reenvio, feito e lote. */
import "../../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { distribuir } from "../../../src/features/avisos/avisos-distribuir.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEquipe, novoAutonomo, SENHA, subir, trocarRegras } from "../../apoio/index.js";

const D = "/v1/equipe/dinheiro/repasses", DIA = 864e5, VELHA = "•••4725", NOVA = "no•••@exemplo.com";
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const nega = (r, error) => { assert.deepEqual([r.status, r.corpo.error], [409, error], JSON.stringify(r.corpo)); return r.corpo; };
async function cena() {
  const eq = await novaEquipe(); await eq.conta.update({ senhaHash: await guardarSenha(SENHA) });
  const pessoa = async () => { const a = await novoAutonomo(); await a.conta.update({ senhaHash: await guardarSenha(SENHA) }); return a; };
  const pix = (a, extra = {}) => M.Repasse.create({ contaId: a.conta.id, tipo: "semanal", dia: "2026-12-25", centavos: 8000, taxaCentavos: 0, situacao: "enviando", chaveMascarada: VELHA, idExterno: `pix-${randomUUID()}-1`, ...extra });
  return { eq, a: await pessoa(), pessoa, pix, ver: async (u) => ok(await eq.n.get(u)) };
}
const trocar = async (a, chave = "nova@exemplo.com") => ok(await a.n.put("/v1/autonomo/pix", { tipo: "email", chave, senha: SENHA }));

test("trocada depois do pedido: aparece igual em tudo o que a equipe lê antes de pagar", async () => {
  const c = await cena(), outra = await c.pessoa(), p = await c.pix(c.a); await c.pix(outra, { tipo: "antecipado", centavos: 5000 }); await trocar(c.a);
  const { alerta } = await c.ver(`${D}/${p.id}`);
  assert.deepEqual([alerta.motivo, alerta.quem, alerta.anterior, alerta.texto], ["trocada-depois-do-pedido", "pessoa", VELHA, "A chave Pix mudou depois deste pedido."]); assert.ok(alerta.trocadaEm);
  const lista = await c.ver(`${D}?situacao=enviando`); assert.deepEqual(lista.itens.map((i) => i.alerta), [alerta, null]); assert.equal(lista.itens[0].chave, NOVA);
  const [sim, nao] = [await c.ver(`${D}?situacao=enviando&alerta=sim`), await c.ver(`${D}?situacao=enviando&alerta=nao`)];
  assert.deepEqual([sim.total, sim.soma, sim.itens[0].id, nao.total, nao.soma], [1, 80, p.id, 1, 50]); assert.equal((await c.eq.n.get(`${D}?alerta=talvez`)).status, 400);
  assert.deepEqual((await c.ver(`${D}/semana`)).comAlerta, { quantos: 1, total: 80 });
  const { filas } = await c.ver("/v1/equipe/filas"); assert.deepEqual([filas.pixComAlerta.quantos, filas.pixComAlerta.total], [1, 80]);
  assert.deepEqual((await c.ver(`/v1/equipe/contas/autonomo/${c.a.conta.id}`)).pix, { tipo: "email", pix: NOVA, alerta }); assert.equal((await c.ver(`/v1/equipe/contas/autonomo/${outra.conta.id}`)).pix.alerta, null);
  const chave = ok(await c.eq.n.post(`${D}/${p.id}/chave`)); assert.deepEqual([chave.chave, chave.trocou, chave.alerta], ["nova@exemplo.com", true, alerta]);
  const csv = (await c.eq.n.get(`${D}.csv?situacao=enviando`)).corpo.toString(); assert.match(csv, /Alerta da chave/); assert.match(csv, /"A chave Pix mudou depois deste pedido\."/); assert.match(csv, /"A própria pessoa";"•••4725"/);
});
test("trocada há pouco, antes do pedido: vale pelos dias da regra; com 0, some; o pago não tem alerta", async () => {
  const c = await cena(), p = await c.pix(c.a), voltar = (dias) => M.sequelize.query("UPDATE repasses SET criado_em = now() + make_interval(mins => 1)").then(() => M.Autonomo.update({ pixTrocadoEm: new Date(Date.now() - dias * DIA), pixTrocadoPor: "equipe", pixAnterior: VELHA }, { where: { contaId: c.a.conta.id } }));
  const motivo = async () => (await c.ver(`${D}/${p.id}`)).alerta?.motivo ?? null, ficha = async () => (await c.ver(`/v1/equipe/contas/autonomo/${c.a.conta.id}`)).pix.alerta?.motivo ?? null;
  await voltar(6.9); assert.deepEqual([await motivo(), await ficha()], ["trocada-recente", "trocada-recente"]); await voltar(7.1); assert.deepEqual([await motivo(), await ficha()], [null, null]);
  await trocarRegras({ CHAVE_PIX_RECENTE_DIAS: 10 }); assert.equal(await motivo(), "trocada-recente"); assert.equal((await c.ver("/v1/equipe/filas")).filas.pixComAlerta.quantos, 1);
  await trocarRegras({ CHAVE_PIX_RECENTE_DIAS: 0 }); await voltar(0); assert.equal(await motivo(), null); ok(await c.eq.n.post(`${D}/${p.id}/feito`));
  await trocarRegras({ CHAVE_PIX_RECENTE_DIAS: 7 }); assert.equal(await motivo(), null, "já pago"); assert.equal((await c.ver(`${D}?situacao=pago&alerta=sim`)).total, 0);
});
test("marcar como feito: sem conferir recusa; com a troca conferida paga, e a auditoria diz o que foi visto", async () => {
  const c = await cena(), p = await c.pix(c.a), feito = (corpo) => c.eq.n.post(`${D}/${p.id}/feito`, corpo); await trocar(c.a);
  const falta = nega(await feito(), "conferir-chave"); assert.deepEqual([falta.chave, falta.pixTipo, falta.alerta.motivo], [NOVA, "email", "trocada-depois-do-pedido"]);
  assert.equal((await feito({ conferido: "sim" })).status, 400); assert.equal((await p.reload()).situacao, "enviando"); assert.equal(await M.Auditoria.count({ where: { acao: "pix.feito" } }), 0);
  await trocar(c.a, "outra@exemplo.com"); const mudou = nega(await feito({ conferido: falta.alerta.trocadaEm }), "chave-trocada");
  assert.deepEqual([mudou.chave, mudou.alerta.anterior], ["ou•••@exemplo.com", NOVA]); assert.notEqual(mudou.alerta.trocadaEm, falta.alerta.trocadaEm);
  assert.equal(ok(await feito({ conferido: mudou.alerta.trocadaEm })).situacao, "pago"); assert.equal(ok(await feito()).repetido, true, "repetir não pede de novo");
  const log = await M.Auditoria.findOne({ where: { acao: "pix.feito" } }); assert.deepEqual(log.detalhe.conferido, mudou.alerta); assert.equal(log.contaId, c.eq.conta.id);
});
test("em lote, o que tem alerta fica de fora com a situação dele, e entra quando é conferido um a um", async () => {
  const c = await cena(), [b, d] = [await c.pessoa(), await c.pessoa()], [p, q, r] = [await c.pix(c.a), await c.pix(b), await c.pix(d)]; await trocar(c.a); await trocar(b);
  const ids = [p.id, q.id, r.id], primeiro = ok(await c.eq.n.post(`${D}/feitos`, { ids }));
  assert.deepEqual([primeiro.feitos, primeiro.falhas.map((f) => [f.id, f.error, f.alerta.motivo])], [[r.id], [p, q].map((x) => [x.id, "conferir-chave", "trocada-depois-do-pedido"])]);
  const conferidos = [{ id: p.id, conferido: primeiro.falhas[0].alerta.trocadaEm }], segundo = ok(await c.eq.n.post(`${D}/feitos`, { ids, conferidos }));
  assert.deepEqual([segundo.feitos, segundo.falhas.map((f) => [f.id, f.error])], [[p.id, r.id], [[q.id, "conferir-chave"]]]);
});
test("devolvido: a lista mostra o alerta antes de reenviar, e a resposta do reenvio também", async () => {
  const c = await cena(), p = await c.pix(c.a, { idExterno: `cred-${randomUUID()}-1`, tipo: "antecipado" }); ok(await c.eq.n.post(`${D}/${p.id}/devolvido`, { motivo: "Chave não encontrada" })); await trocar(c.a);
  assert.equal((await c.ver(`${D}?situacao=falhou&alerta=sim`)).itens[0].alerta.motivo, "trocada-depois-do-pedido");
  assert.equal(ok(await c.eq.n.post(`${D}/${p.id}/reenviar`)).alerta.motivo, "trocada-depois-do-pedido"); assert.equal((await p.reload()).chaveMascarada, NOVA); nega(await c.eq.n.post(`${D}/${p.id}/feito`), "conferir-chave");
});
test("a troca feita pela equipe diz que foi a equipe; cadastrar a primeira chave não é troca", async () => {
  const c = await cena(), p = await c.pix(c.a); await c.a.conta.update({ situacao: "desativada" });
  ok(await c.eq.n.put(`/v1/equipe/pessoas/${c.a.conta.id}/chave-pix`, { tipo: "email", chave: "nova@exemplo.com", senha: SENHA, identidade: "Chamada de vídeo com o documento" })); assert.equal((await c.ver(`${D}/${p.id}`)).alerta.quem, "equipe");
  const b = await c.pessoa(); await b.autonomo.update({ pixCifrado: null }); await trocar(b); assert.equal((await b.autonomo.reload()).pixTrocadoEm, null);
});
test("toda troca avisa no aplicativo e por e-mail, uma vez só, mesmo com tudo desligado nas preferências", async () => {
  const c = await cena(), b = await c.pessoa(), tudo = { perto: false, lembrete: false, pagamentos: false, comprovante: false, canalCelular: false, canalEmail: false, silencio: true, silencioDe: "0", silencioAte: "23" };
  await c.a.conta.update({ preferencias: tudo }); await b.conta.update({ situacao: "desativada", preferencias: { ...tudo, canalEmail: true } }); enviados.length = 0; await trocar(c.a);
  ok(await c.eq.n.put(`/v1/equipe/pessoas/${b.conta.id}/chave-pix`, { tipo: "email", chave: "nova@exemplo.com", senha: SENHA, identidade: "Chamada de vídeo com o documento" }));
  for (const a of [c.a, b]) {
    assert.equal(enviados.filter((e) => e.para === a.conta.email && /chave Pix mudou/.test(e.assunto)).length, 1);
    const [aviso, ...resto] = await M.Evento.findAll({ where: { contaId: a.conta.id } }); assert.deepEqual([aviso.titulo, resto.length], ["Sua chave Pix mudou", 0]); assert.match(aviso.texto, /ainda não saiu também vai/);
  }
  assert.equal((await c.a.n.get("/v1/avisos")).corpo.itens[0].title, "Sua chave Pix mudou");
  await distribuir(); assert.equal(await M.Entrega.count({ where: { contaId: b.conta.id, canal: "email" } }), 0, "o e-mail da troca já saiu: não manda outro igual");
});
