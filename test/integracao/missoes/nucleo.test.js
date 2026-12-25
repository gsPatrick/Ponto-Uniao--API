import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { avisar } from "../../../src/features/avisos/avisar.service.js";
import { paraAutonomo, paraEmpresa } from "../../../src/features/participacao/missao-formato.service.js";
import { acharPessoa, COM_GENTE, comMissao, devolver, fechar, mudar } from "../../../src/features/participacao/participacao.service.js";
import { lancar, saldoDe } from "../../../src/features/saldo/saldo-lancar.service.js";
import { centavosDe, minutosTrabalhados } from "../../../src/utils/horas.js";
import { diaCurto, diaEm, entre, horaDecimal, instante, momentoEm } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos, novaEmpresa, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

const { Cadastro, Evento, Ganho, Historico, Missao, Movimento, sequelize } = modelos;
before(subir); after(descer); beforeEach(limpar);
const MIN = 6e4;

test("dia e hora no fuso da unidade", () => {
  assert.equal(instante("2026-12-24", 570).toISOString(), "2026-12-24T12:30:00.000Z");
  assert.equal(diaEm(new Date("2026-12-25T01:00:00Z")), "2026-12-24");
  assert.equal(momentoEm(new Date("2026-12-25T01:05:00Z")), "2026-12-24T22:05");
  assert.equal(horaDecimal(instante("2026-12-25", 120), "2026-12-24"), 26, "2h da manhã seguinte é 26");
  assert.equal(instante("2026-12-24", 570, "America/Manaus").toISOString(), "2026-12-24T13:30:00.000Z");
  assert.equal(entre("22:00", "02:00"), 240);
  assert.equal(diaCurto("2026-12-25", "2026-12-24"), "Amanhã"); assert.equal(diaCurto("2026-12-28", "2026-12-24"), "Seg, 28/12");
});
test("a conta das horas: tolerância, atraso, saída antes e hora extra", () => {
  const inicioEm = new Date("2026-12-24T12:00:00Z"), m = { inicioEm, funcao: "caixa", duracaoMin: 240, regraVersao: 1 };
  const p = (de, ate, extra) => ({ entradaEm: new Date(+inicioEm + de * MIN), saidaEm: new Date(+inicioEm + ate * MIN), ...extra });
  assert.equal(minutosTrabalhados(m, p(-20, 260)), 240, "chegar antes e sair depois não aumenta");
  assert.equal(minutosTrabalhados(m, p(10, 240)), 240, "10 minutos entram na tolerância");
  assert.equal(minutosTrabalhados(m, p(11, 240)), 229);
  assert.equal(minutosTrabalhados(m, p(0, 120)), 120);
  assert.equal(minutosTrabalhados(m, p(0, 300, { extraMin: 60, extraEstado: "aceita" })), 300);
  assert.equal(minutosTrabalhados(m, p(0, 300, { extraMin: 60, extraEstado: "pedida" })), 240);
  assert.equal(minutosTrabalhados(m, {}), 240, "sem registro vale o combinado");
  assert.equal(centavosDe(229, 2000), 7633);
});
test("fechar grava valor, ganho, sobra e histórico, uma vez só", async () => {
  const { empresa, unidades: [unidade] } = await novaEmpresa(); const a = await novoAutonomo();
  const m = await novaMissao({ empresa, unidade, emHoras: -5, pagaAntes: true, pessoas: [[a.conta, "presente"]] });
  const agir = () => comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 120, { por: a.conta.id, acao: "teste" }, t));
  const rs = await Promise.allSettled([agir(), agir()]);
  assert.deepEqual(rs.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal((await Ganho.findOne()).centavos, 4000); assert.equal(await saldoDe(unidade.id), 4000);
  assert.deepEqual((await Historico.findAll()).map((h) => [h.de, h.para]), [["presente", "finalizada"]]);
});
test("saldo: dois débitos juntos não passam do que há, repetir não lança, e o livro não muda", async () => {
  const { unidades: [u] } = await novaEmpresa();
  const por = (centavos, chave) => sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: centavos > 0 ? "recarga" : "missao", centavos, texto: "x", chave }, t));
  await por(1000, "r1"); await por(1000, "r1"); assert.equal(await saldoDe(u.id), 1000);
  const rs = await Promise.allSettled([por(-700, "a"), por(-700, "b")]);
  assert.deepEqual(rs.map((r) => r.status).sort(), ["fulfilled", "rejected"]); assert.equal(await saldoDe(u.id), 300);
  await assert.rejects(Movimento.update({ centavos: 9 }, { where: {} }), /não muda/); await assert.rejects(Movimento.destroy({ where: {} }), /não muda/);
});
test("se a ação falha, aviso e movimento somem junto", async () => {
  const { empresa, unidades: [unidade] } = await novaEmpresa(); const a = await novoAutonomo();
  const m = await novaMissao({ empresa, unidade, pagaAntes: true, pessoas: [[a.conta, "reservada"]] });
  await assert.rejects(comMissao(m.id, async (x, t) => {
    await mudar(acharPessoa(x, a.conta.id), { situacao: "falta" }, { acao: "falta" }, t); await devolver(x, 500, "Falta", { chave: "f" }, t);
    await avisar({ conta: a.conta.id, tipo: "evento", titulo: "x", missao: m.id }, t); throw new Error("caiu");
  }), /caiu/);
  assert.deepEqual([await Evento.count(), await Movimento.count(), await Historico.count()], [0, 0, 0]);
});
test("cada lado recebe só o que pode ver", async () => {
  const { empresa, unidades: [unidade] } = await novaEmpresa(); const [a, b] = [await novoAutonomo(), await novoAutonomo()];
  const { id } = await novaMissao({ empresa, unidade, codigo: "654321", pessoas: [[a.conta, "confirmada"], [b.conta, "reservada"]] });
  const m = await Missao.findByPk(id, { include: COM_GENTE });
  const meu = JSON.stringify(paraAutonomo(m, a.conta.id));
  for (const v of ["654321", b.autonomo.nome, b.conta.id, "Gestor"]) assert(!meu.includes(v), v);
  assert.deepEqual(paraAutonomo(m, a.conta.id).people.map((p) => p.id), ["voce", "x1"]);
  const loja = paraEmpresa(m); assert.equal(loja.code, "654321"); assert.deepEqual(loja.people.map((p) => p.name), [a.autonomo.nome, b.autonomo.nome]);
  assert(!JSON.stringify(loja).includes("52998224725"));
});
test("o rascunho do cadastro fica cifrado, inclusive o CPF do responsável", async () => {
  const { conta } = await novoAutonomo();
  await Cadastro.create({ contaId: conta.id, tipo: "empresa", dados: { respCpf: "529.982.247-25", respNome: "Sônia Prates" } });
  const [[linha]] = await sequelize.query("SELECT encode(dados_cifrados, 'escape') AS x, row_to_json(cadastros)::text AS tudo FROM cadastros");
  for (const v of ["529.982", "Sônia", "respCpf"]) assert(!linha.x.includes(v) && !linha.tudo.includes(v));
  assert.equal((await Cadastro.findOne()).dados.respCpf, "529.982.247-25");
});
