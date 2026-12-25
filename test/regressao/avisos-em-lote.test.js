/** 25/12/2026. `avisos-entregar` fazia dez entregas ao mesmo tempo, cada uma com várias leituras: com muito aviso para sair, a API ficava sem conexão. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { distribuir } from "../../src/features/avisos/avisos-distribuir.service.js";
import { entregar } from "../../src/features/avisos/avisos-entregar.service.js";
import { enviados, simular } from "../../src/providers/email/index.js";
import { adiantar } from "../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novoAutonomo, subir } from "../apoio/index.js";

const { Conta, Entrega, Evento, sequelize } = M, QUANTAS = 45; // mais de quatro lotes
before(subir); after(descer); beforeEach(limpar);
async function conexoes(fn) {
  const { pool } = sequelize.connectionManager, pegar = pool.acquire.bind(pool); let maximo = 0;
  pool.acquire = async (...a) => { const c = await pegar(...a); maximo = Math.max(maximo, pool.using); return c; };
  try { await fn(); } finally { delete pool.acquire; }
  return maximo;
}
/** Uma pessoa de verdade e as outras copiadas dela: só o que o aviso lê. */
async function aEsperar() {
  const { conta } = await novoAutonomo(), { id: _, ...igual } = conta.get({ plain: true });
  const contas = [conta, ...await Conta.bulkCreate(Array.from({ length: QUANTAS - 1 }, (_x, i) => ({ ...igual, email: `p${i}@exemplo.com`, cpfIndice: `teste-${i}`, preferencias: { canalEmail: true } })))];
  await conta.update({ preferencias: { canalEmail: true } });
  await Evento.bulkCreate(contas.map((c, i) => ({ contaId: c.id, tipo: "evento", titulo: `Aviso ${i}`, texto: "Confira.", em: new Date() })));
  while (await distribuir()); adiantar(1000); enviados.length = 0;
}
const ateAcabar = async (volta = entregar) => { for (let antes = Infinity, resta; ; antes = resta) { await volta(); resta = await Entrega.count({ where: { situacao: "esperando" } }); if (!resta) return; assert(resta < antes, "a volta não andou"); } };
const cadaUmUmaVez = () => { assert.equal(enviados.length, QUANTAS); assert.equal(new Set(enviados.map((x) => x.para)).size, QUANTAS); };

test("muitos avisos saem todos, cada um uma vez, com uma conexão só", async () => { await aEsperar(); assert.equal(await conexoes(() => ateAcabar()), 1); cadaUmUmaVez(); });
test("três cópias da API entregando juntas: ninguém recebe duas vezes", async () => { await aEsperar(); await ateAcabar(() => Promise.all([entregar(), entregar(), entregar()])); cadaUmUmaVez(); });
test("servidor de e-mail fora: cada um fica para depois, e a volta termina", async () => {
  await aEsperar(); simular.erro = Object.assign(new Error("fora"), { code: "ECONNECTION" });
  try { assert.equal(await entregar(), QUANTAS); } finally { simular.erro = null; }
  assert.equal(await Entrega.count({ where: { situacao: "esperando", tentativas: 1 } }), QUANTAS); adiantar(61e3); await ateAcabar(); cadaUmUmaVez();
});
