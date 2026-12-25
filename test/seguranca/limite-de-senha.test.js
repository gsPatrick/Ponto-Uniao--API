/** Oito senhas erradas em 15 minutos travam. A certa não gasta tentativa, e também não apaga os erros. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { darPasse } from "../../src/features/biometria/desafio.service.js";
import { exigirSenha } from "../../src/features/conta/seguranca.service.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { adiantar } from "../../src/utils/relogio.js";
import { SENHA, descer, limpar, novoAutonomo, subir } from "../apoio/index.js";

let hash, conta;
before(async () => { await subir(); hash = await guardarSenha(SENHA); }); after(descer);
beforeEach(async () => { adiantar(0); await limpar(); ({ conta } = await novoAutonomo()); await conta.update({ senhaHash: hash }); });
const tentar = (senha) => exigirSenha(conta, senha).then(() => "certa", (e) => e.statusCode);
const seguidas = async (senha, vezes) => { const r = []; for (let i = 0; i < vezes; i++) r.push(await tentar(senha)); return r; };

test("senha certa não gasta tentativa: vinte seguidas passam, e o passe da biometria também", async () => {
  assert.deepEqual(new Set(await seguidas(SENHA, 20)), new Set(["certa"])); for (let i = 0; i < 10; i++) assert.equal(await tentar(await darPasse(conta.id)), "certa");
});
test("oito erradas travam até a certa, e o prazo libera", async () => {
  const r = await seguidas("errada-123", 9); assert(r.slice(0, 8).every((x) => x !== 429)); assert.equal(r[8], 429); assert.equal(await tentar(SENHA), 429); adiantar(16 * 6e4); assert.equal(await tentar(SENHA), "certa");
});
test("a certa no meio não apaga os erros", async () => {
  await seguidas("errada-123", 7); assert.deepEqual(await seguidas(SENHA, 3), ["certa", "certa", "certa"]); assert.notEqual(await tentar("errada-123"), 429); assert.equal(await tentar("errada-123"), 429);
});
test("trinta erradas ao mesmo tempo: no máximo oito são conferidas", async () => {
  const r = await Promise.all(Array.from({ length: 30 }, () => tentar("errada-123"))); assert.equal(r.filter((x) => x !== 429).length, 8);
});
