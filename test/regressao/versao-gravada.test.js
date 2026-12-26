import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fecharRepasses } from "../../src/features/ganhos/repasse-semanal.service.js";
import { fecharFaturas } from "../../src/features/faturas/fechar-faturas.service.js";
import { acharPessoa, comMissao, fechar } from "../../src/features/participacao/participacao.service.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";

const DIA = 864e5;
before(subir); after(descer); beforeEach(async () => { adiantar(0); await limpar(); });
/** A versão que o código manda gravar, antes de o banco preencher o que faltar. */
const mandou = (Modelo) => { const vistos = []; Modelo.addHook("beforeCreate", "espia", (x) => { vistos.push(x.regraVersao); }); return { vistos, fim: () => Modelo.removeHook("beforeCreate", "espia") }; };
async function trabalhou() {
  const e = await novaEmpresa(), a = await novoAutonomo(), m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: -30, pessoas: [[a.conta, "presente"]] });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, a.conta.id), 240, { por: e.conta.id, acao: "horas" }, t));
  return { ...e, a };
}
/** O Pix da semana nascia sem dizer a versão e dependia do valor padrão do banco. 25/12/2026. */
test("o Pix da semana grava a versão das regras", async () => {
  const v = await trocarRegras({ RESERVA_DIAS: 6 }); await trabalhou(); adiantar(12 * DIA);
  const espia = mandou(M.Repasse); try { await fecharRepasses(); } finally { espia.fim(); }
  assert.deepEqual(espia.vistos, [v]);
});
/** A cobrança de fatura tinha o mesmo problema. 25/12/2026. */
test("a cobrança de fatura grava a versão das regras", async () => {
  const v = await trocarRegras({ FATURA_LIGADA: true }), e = await trabalhou(); adiantar(40 * DIA); await fecharFaturas();
  const f = await M.Fatura.findOne({ where: { empresaId: e.empresa.id } }); assert.ok(f, `sem fatura em ${agora().toISOString()}`);
  const espia = mandou(M.Cobranca); let r; try { r = await e.n.post(`/v1/empresa/faturas/${f.id}/cobranca`, { metodo: "pix" }); } finally { espia.fim(); }
  assert.equal(r.status, 201, JSON.stringify(r.corpo)); assert.deepEqual(espia.vistos, [v]);
});
/** Turma, inscrição e alerta sem versão ficavam com a 1, mesmo com outra valendo. 25/12/2026. */
test("no banco, o valor padrão da versão é sempre o de agora", async () => {
  const [linhas] = await M.sequelize.query("SELECT table_name AS t, column_default AS d FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'regra_versao' ORDER BY 1");
  assert.ok(linhas.length >= 9); for (const { t, d } of linhas) assert.equal(d, "regra_atual()", t);
});
