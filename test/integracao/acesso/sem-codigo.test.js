/** Provisório, de 28/12/2026: sem servidor de e-mail, entrar não pede código. Com ele ligado, o código volta sozinho. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { simular } from "../../../src/providers/email/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { descer, limpar, navegador, novaEquipe, novoAutonomo, SENHA, subir } from "../../apoio/index.js";

before(subir); after(async () => { simular.caixa = false; await descer(); }); beforeEach(async () => { await limpar(); simular.caixa = false; });
const hash = await guardarSenha(SENHA), entrar = (conta, senha = SENHA, n = navegador()) => n.post("/v1/acesso/entrar", { email: conta.email, senha }).then((r) => ({ ...r, n }));

for (const [quem, criar, tipo] of [["a equipe", () => novaEquipe({ dono: true }), "equipe"], ["quem ligou as duas etapas", () => novoAutonomo(), "autonomo"]]) test(`${quem}: na caixa provisória entra só com a senha; com e-mail de verdade, o código volta`, async () => {
  const { conta } = await criar(); await conta.update({ senhaHash: hash, duasEtapas: true });
  assert.deepEqual((await entrar(conta)).corpo, { duasEtapas: true });
  simular.caixa = true;
  const r = await entrar(conta); assert.equal(r.status, 200); assert.deepEqual([r.corpo.tipo, r.corpo.destino], [tipo, "area"]); assert.equal((await r.n.get("/v1/acesso/eu")).status, 200, "a sessão abriu");
  assert.equal((await entrar(conta, "senha-errada-9")).status, 401, "a senha continua valendo");
});
test("quem ainda não confirmou o e-mail continua confirmando", async () => {
  const { conta } = await novoAutonomo(); await conta.update({ senhaHash: hash, emailConfirmadoEm: null }); simular.caixa = true;
  assert.deepEqual((await entrar(conta)).corpo, { confirmarEmail: true });
});
