/** A conferência final da carga precisa acusar cada estrago. Sem isto, "nenhuma falha" não provaria nada. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { comBanco } from "../../apoio/banco-de-teste.js";
import { env } from "../../../src/config/env.js";
import { conferir } from "../../carga/conferir.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const achados = () => comBanco(env.DATABASE_URL, conferir);

test("banco certo não acusa nada", async () => {
  const e = await novaEmpresa(), a = await novoAutonomo();
  await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], vagas: 1, pessoas: [[a.conta, "reservada"]] });
  assert.deepEqual(await achados(), []);
});
test("acusa lugar a mais, duas missões no mesmo horário, saldo negativo e Pix que não fecha", async () => {
  const e = await novaEmpresa(), [u] = e.unidades, a = await novoAutonomo(), b = await novoAutonomo(), loja = { empresa: e.empresa, unidade: u };
  await novaMissao({ ...loja, vagas: 1, pessoas: [[a.conta, "reservada"], [b.conta, "reservada"]] });
  await novaMissao({ ...loja, vagas: 1, pessoas: [[a.conta, "confirmada"]] });
  const turma = await M.Turma.create({ nome: "x", lugar: "x", lugares: 1 });
  for (const x of [a, b]) await M.TurmaInscricao.create({ turmaId: turma.id, contaId: x.conta.id, inscritaEm: agora() });
  await M.Movimento.create({ unidadeId: u.id, tipo: "missao", centavos: -1, texto: "x", chave: "x", em: agora() });
  const foi = await novaMissao({ ...loja, emHoras: -48, pessoas: [[b.conta, "finalizada"]] }), p = await M.Participacao.findOne({ where: { missaoId: foi.id } });
  const pix = (centavos, dia) => M.Repasse.create({ contaId: b.conta.id, dia, tipo: "semanal", centavos });
  const [torto] = [await pix(7999, diaEm(agora())), await pix(100, "2026-01-01")];
  await M.Ganho.create({ contaId: b.conta.id, participacaoId: p.id, missaoId: foi.id, centavos: 8000, repasseId: torto.id, repassePrevisto: diaEm(agora()) });
  assert.deepEqual(await achados(), ["missão com mais gente do que lugares: 1", "pessoa em duas missões no mesmo horário: 1", "turma com mais gente do que lugares: 1", "unidade com saldo negativo: 1", "Pix que não bate com os ganhos dele: 1", "Pix sem ganho nenhum: 1"]);
});
