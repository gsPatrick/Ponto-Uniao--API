/** O que só cresce: entregas de aviso, avisos de passagem e envio interrompido. Sessão e auditoria ficam até o advogado dizer o prazo. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { mkdir, readdir, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { env } from "../../../src/config/env.js";
import { limpar as limparVelhos } from "../../../src/features/tarefas/limpeza.service.js";
import { criarLocal } from "../../../src/providers/armazenamento/local.js";
import { descer, limpar, modelos, novaEmpresa, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

const { Auditoria, Entrega, Evento, Sessao, sequelize } = modelos;
const HA = (dias) => new Date(Date.now() - dias * 864e5);
before(subir); after(descer); beforeEach(limpar);
const evento = (campos) => Evento.create({ tipo: "perto", titulo: "Aviso", texto: "", em: HA(100), distribuidoEm: HA(100), ...campos });
async function entrega(e, contaId, situacao, dias, canal = "email") {
  const x = await Entrega.create({ eventoId: e.id, contaId, canal, situacao, proximaEm: HA(dias) });
  await sequelize.query("UPDATE entregas SET atualizado_em = :quando WHERE id = :id", { replacements: { id: x.id, quando: HA(dias) } });
  return x.id;
}
const ids = async (Model) => (await Model.findAll({ attributes: ["id"] })).map((x) => x.id).sort();

test("entrega fechada há mais de 30 dias sai; a recente, a que espera e o próprio aviso ficam", async () => {
  const { conta } = await novoAutonomo(), e = await evento({ contaId: conta.id, tipo: "evento" }), outro = await evento({ contaId: conta.id, tipo: "evento" });
  await entrega(e, conta.id, "enviada", 31); await entrega(e, conta.id, "falhou", 31, "push"); await entrega(e, conta.id, "dispensada", 31, "whats");
  const ficam = [await entrega(outro, conta.id, "enviada", 29), await entrega(outro, conta.id, "esperando", 40, "push")];
  await Promise.all([limparVelhos(), limparVelhos()]);
  assert.deepEqual(await ids(Entrega), ficam.sort()); assert.deepEqual(await ids(Evento), [e.id, outro.id].sort());
});
test("convite e lembrete de missão que acabou saem depois de 90 dias; o que segura repetição ou conta uma decisão fica", async () => {
  const { empresa, unidades: [unidade] } = await novaEmpresa(), { conta } = await novoAutonomo();
  const velha = await novaMissao({ empresa, unidade, emHoras: -24 * 95 }), aberta = await novaMissao({ empresa, unidade }), contaId = conta.id;
  for (const tipo of ["perto", "abriu", "presenca", "lembrete", "vagas", "chegou"]) await evento({ contaId, tipo, missaoId: velha.id, chave: `${tipo}:x` });
  const ficam = [
    await evento({ contaId, missaoId: velha.id, em: HA(89) }), await evento({ contaId, missaoId: aberta.id }), await evento({ contaId, missaoId: velha.id, distribuidoEm: null }),
    await evento({ contaId, tipo: "cancelada", missaoId: velha.id }), await evento({ empresaId: empresa.id, tipo: "saldoBaixo", chave: "saldo-baixo:1" }), await evento({ contaId, tipo: "evento", chave: "documento:1" }),
  ];
  const esperando = await evento({ contaId, missaoId: velha.id }); await entrega(esperando, contaId, "esperando", 100);
  await limparVelhos(); assert.deepEqual(await ids(Evento), [...ficam, esperando].map((e) => e.id).sort());
});
test("mais de um lote sai na mesma limpeza", async () => {
  const { conta } = await novoAutonomo(), { empresa, unidades: [unidade] } = await novaEmpresa(), m = await novaMissao({ empresa, unidade, emHoras: -24 * 95 });
  await Evento.bulkCreate(Array.from({ length: 1201 }, () => ({ contaId: conta.id, missaoId: m.id, tipo: "abriu", titulo: "Abriu um lugar", texto: "", em: HA(100), distribuidoEm: HA(100) })));
  await limparVelhos(); assert.equal(await Evento.count(), 0);
});
test("sessão encerrada e auditoria antigas não são apagadas", async () => {
  const { conta } = await novoAutonomo();
  await Sessao.create({ contaId: conta.id, tokenHash: randomUUID(), ip: "10.0.0.1", ultimoAcesso: HA(900), encerradaEm: HA(900) }); await Auditoria.create({ contaId: conta.id, acao: "teste", alvo: "x", detalhe: {}, em: HA(4000) });
  const antes = [await Sessao.count(), await Auditoria.count()]; await limparVelhos(); assert.deepEqual([await Sessao.count(), await Auditoria.count()], antes);
});
test("envio interrompido sai da pasta depois de um dia; o que está em andamento e o arquivo pronto ficam", async () => {
  const [id, solto] = [randomUUID(), randomUUID()], pasta = join(env.ARQUIVOS_PASTA, id.slice(0, 2)), nome = (x) => join(pasta, x);
  const [velho, novo] = [`${id}.${randomUUID()}.novo`, `${id}.${randomUUID()}.novo`];
  await mkdir(pasta, { recursive: true });
  for (const [x, dias] of [[velho, 2], [novo, 0], [id, 400], [`${solto}.novo`, 400]]) { await writeFile(nome(x), "x"); await utimes(nome(x), HA(dias), HA(dias)); }
  await limparVelhos();
  assert.deepEqual([velho, novo, id, `${solto}.novo`].map((x) => existsSync(nome(x))), [false, true, true, true]);
  for (const x of [novo, id, `${solto}.novo`]) rmSync(nome(x));
});
test("pasta que ainda não existe não é erro, e guardar continua sem deixar sobra", async () => {
  const pasta = mkdtempSync(join(tmpdir(), "local-")), id = randomUUID();
  try {
    assert.equal(await criarLocal(join(pasta, "nada")).limparInterrompidos(new Date()), 0);
    const local = criarLocal(pasta); await local.guardar(id, Buffer.from("oi")); assert.deepEqual(await readdir(join(pasta, id.slice(0, 2))), [id]);
    assert.equal(await local.limparInterrompidos(new Date(Date.now() + 1000)), 0); assert.equal(String(await local.ler(id)), "oi");
  } finally { rmSync(pasta, { recursive: true }); }
});
