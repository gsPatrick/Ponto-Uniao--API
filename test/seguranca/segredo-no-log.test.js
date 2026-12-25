/** Os caminhos de erro da Efí, com o log no nível mais falador: nenhum segredo sai escrito, inteiro, em base64 ou em pedaço. */
import "../apoio/modo-manual.js";
import { escrito } from "../apoio/log-aberto.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { testar } from "../../src/features/gateway/credenciais.service.js";
import { criarEfi } from "../../src/providers/pagamentos/efi/index.js";
import { sequelize } from "../../src/models/index.js";
import { guardarSenha } from "../../src/utils/cripto.js";
import { log } from "../../src/utils/log.js";
import { CHAVE, CLIENTE, SENHA_P12, certificados, subirEfi } from "../apoio/efi-falsa.js";
import { SENHA, descer, limpar, novaEquipe, subir } from "../apoio/index.js";

const URL = "/v1/equipe/gateway", TOKEN = "token-de-acesso-marcado-3333", CPF = "52998224725";
let certs, f, dono, n, hash;
before(async () => { await subir(); hash = await guardarSenha(SENHA); certs = certificados(); f = await subirEfi(certs); f.valeToken = TOKEN; });
after(async () => { await f.descer(); await descer(); });
beforeEach(async () => { await limpar(); f.defeito = null; ({ conta: dono, n } = await novaEquipe({ dono: true })); await dono.update({ senhaHash: hash }); escrito.length = 0; });
const corpo = (extra) => ({ senha: SENHA, ambiente: "teste", ...CLIENTE, certificado: certs.p12ComSenha, senhaCertificado: SENHA_P12, chavePix: CHAVE, ...extra });
const b64 = (t) => Buffer.from(t).toString("base64");
/** Também em pedaços: uma mensagem cortada ainda entrega. */
function procurar(onde) {
  const p12 = [certs.p12, certs.p12ComSenha].flatMap((c) => [c.slice(0, 40), c.slice(300, 340), c.slice(-40), Buffer.from(c, "base64").toString("hex").slice(200, 240)]);
  const segredos = { clientSecret: CLIENTE.clientSecret, "fim do clientSecret": CLIENTE.clientSecret.slice(-14), clientId: CLIENTE.clientId, basic: b64(`${CLIENTE.clientId}:${CLIENTE.clientSecret}`), secretBase64: b64(CLIENTE.clientSecret), senhaP12: SENHA_P12, token: TOKEN, chave: CHAVE, senha: SENHA, ...Object.fromEntries(p12.map((v, i) => [`p12 ${i}`, v])) };
  const achados = Object.entries(segredos).filter(([, v]) => onde.includes(v)).map(([k]) => k); assert.deepEqual(achados, []);
}
/** O teste de conexão aceita 10 em 10 minutos. */
const limparLimite = () => sequelize.query("DELETE FROM limites");
const tudo = () => escrito.join("\n");

test("o próprio teste enxerga: o que é escrito no log ou no console chega aqui, e um segredo solto é achado", () => {
  log.error({ motivo: CLIENTE.clientSecret }, "solto"); assert.throws(() => procurar(tudo())); escrito.length = 0; console.error(TOKEN); assert.throws(() => procurar(tudo())); escrito.length = 0; log.debug("fala"); assert.equal(escrito.length, 1);
});
test("certificado ruim, senha errada, campo estranho e senha do dono errada: nada escrito nem respondido", async () => {
  const respostas = [];
  for (const extra of [{ certificado: b64(`lixo ${CLIENTE.clientSecret}`) }, { senhaCertificado: `${SENHA_P12}-errada` }, { senhaCertificado: undefined }, { certificado: "@@@" }, { senha: `${SENHA}-errada` }, { clientSecret: `${CLIENTE.clientSecret} com espaço` }, { [CLIENTE.clientSecret]: 1 }, {}]) respostas.push(await n.post(`${URL}/credenciais`, corpo(extra)));
  assert.deepEqual(respostas.map((r) => r.status < 300), [false, false, false, false, false, false, false, true]);
  assert(escrito.some((l) => l.includes("credenciais_gateway")), "o SQL precisa estar no log deste teste"); procurar(tudo()); 
  // O campo que não existe volta com o nome que a pessoa mandou, só para ela. Nas outras, nada volta.
  procurar(JSON.stringify(respostas.filter((r, i) => i !== 6).map((r) => r.corpo)));
});
test("Efí fora, resposta inesperada e credencial recusada: nem no teste de conexão, nem no que o sistema registra", async () => {
  const { corpo: c } = await n.post(`${URL}/credenciais`, corpo()); escrito.length = 0;
  const eco = { segredo: CLIENTE.clientSecret, token: TOKEN, certificado: certs.p12 };
  const defeitos = {
    fora: () => "cair-antes", caiu: () => "cair-depois", meio: () => "meio", demora: () => "demorar", html: () => "504",
    recusada: () => ({ status: 401, nome: "invalid_client" }), "nome com segredo": () => ({ status: 400, nome: CLIENTE.clientSecret.slice(0, 60) }), "nome com token": (p) => (p.caminho.includes("oauth") ? null : { status: 422, nome: TOKEN }),
    "html com segredo": () => ({ status: 502, html: JSON.stringify(eco) }), "corpo trocado": (p) => (p.caminho.includes("oauth") ? null : { mentir: () => eco }), "token estranho": () => ({ mentir: () => ({ ...eco, access_token: 7 }) }),
  };
  const id = `pix-${randomUUID()}-1`, cob = `cob-${randomUUID()}`; let erros = 0;
  for (const [nome, defeito] of Object.entries(defeitos)) {
    f.defeito = defeito; const r = await testar(dono, c.id, { ciente: true }, "", { ...f.opcoes, tempoMs: 200 }).catch((e) => e); procurar(JSON.stringify(r)); procurar(String(r?.stack));
    const efi = criarEfi({ ...f.credencial, certificado: certs.p12ComSenha, senhaCertificado: SENHA_P12 }, { ...f.opcoes, tempoMs: 200 });
    for (const fazer of [() => efi.enviarPix({ id, centavos: 100, tipo: "cpf", chave: CPF, cpf: CPF }), () => efi.consultarPix(id), () => efi.criarCobranca({ id: cob, metodo: "pix", centavos: 100, venceEm: new Date(Date.now() + 6e5) }), () => efi.consultarCobranca(cob), () => efi.saldoNaConta()]) {
      // Os dois jeitos de o sistema registrar um erro: só a mensagem (pix.service) e o erro inteiro (middlewares/erro).
      try { await fazer(); } catch (e) { erros += 1; log.error({ motivo: e.message }, "banco não respondeu"); log.error({ err: e }, "erro não previsto"); console.error(e); }
    }
    efi.fechar(); procurar(tudo()); assert(!tudo().includes(CPF), `CPF em ${nome}`); await limparLimite();
  }
  assert(erros >= 40, `só ${erros} erros`); f.defeito = null;
});
test("certificado que não abre na hora da chamada, e a rota de verdade com erro interno", async () => {
  for (const extra of [{ certificado: b64("quebrado") }, { certificado: certs.p12ComSenha, senhaCertificado: "outra-senha-marcada" }]) {
    let erro; try { const e = criarEfi({ ...f.credencial, ...extra }, f.opcoes); await e.saldoNaConta(); } catch (e) { erro = e; log.error({ err: e, motivo: e.message }, "x"); } assert(erro);
  }
  const { corpo: c } = await n.post(`${URL}/credenciais`, corpo()), r = await n.post(`${URL}/credenciais/${c.id}/testar`, { ciente: true }); assert.equal(r.status, 500); assert.match(tudo(), /erro não previsto/); procurar(tudo()); assert(!tudo().includes("outra-senha-marcada"));
});
test("se alguém registrar a credencial por engano, o log esconde, solta ou dentro de outro objeto", () => {
  const credencial = { clientSecret: CLIENTE.clientSecret, certificado: certs.p12, senhaCertificado: SENHA_P12, access_token: TOKEN, authorization: `Bearer ${TOKEN}`, pfx: certs.p12, passphrase: SENHA_P12, segredoDoAviso: "x" };
  log.error(credencial, "solta"); log.error({ credencial }, "dentro"); log.error({ err: Object.assign(new Error("falhou"), credencial) }, "no erro"); assert.equal(escrito.length, 3); procurar(tudo());
});
