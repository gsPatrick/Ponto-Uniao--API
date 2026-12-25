/** O provedor da Efí contra uma Efí falsa que cai, demora, repete, troca a ordem, mente e nega. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { criarEfi } from "../../src/providers/pagamentos/efi/index.js";
import { cobrancaDe, idEnvioDe, pixDe, txidDe } from "../../src/providers/pagamentos/efi/ids.js";
import { provedorDe } from "../../src/providers/pagamentos/index.js";
import { CHAVE, certificados, CLIENTE, SENHA_P12, subirEfi } from "../apoio/efi-falsa.js";

let certs, f, efi;
before(() => { certs = certificados(); });
beforeEach(async (t) => { f = await subirEfi(certs); efi = criarEfi(f.credencial, f.opcoes); });
const fim = async () => { efi.fechar(); await f.descer(); };
const caso = (nome, fn) => test(nome, async () => { try { await fn(); } finally { await fim(); } });
const novoPix = (extra) => ({ id: `pix-${randomUUID()}-1`, centavos: 9000, tipo: "cpf", chave: "52998224725", ...extra });
const novaCob = (extra) => ({ id: `cob-${randomUUID()}`, metodo: "pix", centavos: 110000, venceEm: new Date(Date.now() + 864e5), descricao: "SALDO", ...extra });
const envios = () => f.pedidos.filter((p) => p.startsWith("PUT /v3")).length;

caso("os nossos ids cabem no formato da Efí e voltam iguais", () => {
  const u = randomUUID();
  assert.match(txidDe(`cob-${u}`), /^[a-zA-Z0-9]{26,35}$/); assert.equal(cobrancaDe(txidDe(`cob-${u}`)), `cob-${u}`);
  const vistos = new Set(); for (const t of ["pix", "cred"]) for (const n of [1, 9, 10, 35, 36, 1295]) { const id = `${t}-${u}-${n}`, e = idEnvioDe(id); assert.match(e, /^[a-zA-Z0-9]{1,35}$/); assert.equal(pixDe(e), id); vistos.add(e); }
  assert.equal(vistos.size, 12); for (const ruim of ["", "pix-1", `pix-${u}`, `pix-${u}-0`, `pix-${u}-1296`, `cob-${u}-1`]) assert.throws(() => idEnvioDe(ruim), /formato/);
  for (const estranho of [undefined, null, "", "4", "identificadorEnvio123456789", {}]) { assert.equal(pixDe(estranho), null); assert.equal(cobrancaDe(estranho), null); }
});
caso("recarga: cria o código uma vez, e repetir devolve o mesmo", async () => {
  const c = novaCob(), um = await efi.criarCobranca(c); assert.match(um.codigo, /^0002/); assert.deepEqual(await efi.criarCobranca(c), um); assert.equal(f.cobs.size, 1);
  assert.equal(f.cobs.get(txidDe(c.id)).valor.original, "1100.00"); await assert.rejects(efi.criarCobranca(novaCob({ metodo: "boleto" })), (e) => e.code === "so-pix");
});
caso("recarga: caiu depois de criar, a próxima tentativa continua a mesma", async () => {
  const c = novaCob(); for (const d of ["cair-depois", "demorar", "meio", "504"]) { f.defeito = (p) => (p.metodo === "PUT" ? d : null); await assert.rejects(efi.criarCobranca(c), (e) => e.incerto); }
  f.defeito = null; assert.match((await efi.criarCobranca(c)).codigo, /^0002/); assert.equal(f.cobs.size, 1);
});
caso("recarga: código com outro valor, de outra conta ou de outra cobrança nunca chega à empresa", async () => {
  for (const mentir of [(c) => ({ ...c, valor: { original: "1.00" } }), (c) => ({ ...c, chave: "outra" }), (c) => ({ ...c, txid: "x" }), (c) => ({ ...c, pixCopiaECola: "" }), () => ({})]) {
    f.defeito = (p) => (p.caminho.startsWith("/v2/cob") ? { mentir } : null); await assert.rejects(efi.criarCobranca(novaCob()), /resposta-/);
  }
});
caso("recarga: a consulta diz o que entrou, também quando veio outro valor", async () => {
  const c = novaCob(), txid = txidDe(c.id); assert.equal((await efi.consultarCobranca(c.id)).situacao, "aberta");
  await efi.criarCobranca(c); assert.equal((await efi.consultarCobranca(c.id)).situacao, "aberta");
  f.pagar(txid, "500.10"); const r = await efi.consultarCobranca(c.id); assert.deepEqual([r.situacao, r.centavos, r.em.toISOString()], ["paga", 50010, "2026-12-25T12:00:00.000Z"]);
  f.cobs.get(txid).status = "REMOVIDA_PELO_PSP"; assert.equal((await efi.consultarCobranca(c.id)).situacao, "cancelada");
});
caso("Pix de saída: o aceite não é o pagamento, e o valor sai exato", async () => {
  const p = novoPix({ centavos: 1, tipo: "celular", chave: "11987654321", cpf: "52998224725" }); assert.equal((await efi.enviarPix(p)).situacao, "enviando");
  assert.deepEqual(f.debitos, [{ envio: idEnvioDe(p.id), valor: "0.01" }]); assert.deepEqual(f.envios.get(idEnvioDe(p.id)).favorecido, { chave: "+5511987654321", cpf: "52998224725" });
  const r = await efi.consultarPix(p.id); assert.deepEqual([r.situacao, r.centavos], ["pago", 1]); assert.equal((await efi.consultarPix(novoPix().id)).situacao, "desconhecido");
});
caso("caiu no meio do envio: tentar de novo com o mesmo id nunca paga duas vezes", async () => {
  for (const d of ["cair-antes", "cair-depois", "demorar", "meio", "504"]) {
    const p = novoPix(), antes = f.debitos.length; f.defeito = (x) => (x.caminho.startsWith("/v3") ? d : null);
    await assert.rejects(efi.enviarPix(p), (e) => e.incerto, d); f.defeito = null;
    if ((await efi.consultarPix(p.id)).situacao === "desconhecido") await efi.enviarPix(p);
    for (let i = 0; i < 3; i++) await efi.enviarPix(p); // mesmo quem insistisse sem perguntar
    assert.equal(f.debitos.length, antes + 1, d); assert.equal((await efi.consultarPix(p.id)).situacao, "pago", d);
  }
});
caso("dez envios do mesmo Pix ao mesmo tempo: um débito só", async () => {
  const p = novoPix(), rs = await Promise.all(Array.from({ length: 10 }, () => efi.enviarPix(p))); assert.equal(f.debitos.length, 1); assert(rs.every((r) => ["enviando", "pago"].includes(r.situacao))); assert.equal(f.tokens, 1);
});
caso("a Efí diz duplicado, mas ainda não acha o envio: espera, não falha nem repete", async () => {
  f.defeito = (p) => (p.caminho.startsWith("/v3") ? { status: 409, nome: "id_envio_duplicado" } : null); assert.equal((await efi.enviarPix(novoPix())).situacao, "enviando"); assert.equal(envios(), 1);
});
caso("só chave errada vira falha. Saldo, limite e problema da nossa conta esperam a equipe", async () => {
  for (const nome of ["chave_favorecido_nao_encontrada", "chave_nao_pertence_ao_documento"]) { f.resultado = () => ({ status: 400, nome }); const r = await efi.enviarPix(novoPix()); assert.equal(r.situacao, "falhou"); assert.match(r.motivo, /chave Pix/); }
  for (const [status, nome] of [[422, "pagamento_negado"], [400, "documento_bloqueado"], [400, "chave_invalida"], [400, "valor_invalido"], [429, "balde_fichas_vazio"], [403, "AcessoNegado"], [500, "erro_aplicacao"], [400, "nome_novo"]]) {
    f.resultado = () => ({ status, nome }); await assert.rejects(efi.enviarPix(novoPix()), (e) => e.codigo === nome && e.status === status);
  }
  assert.equal(f.debitos.length, 0);
});
caso("a recusa mentiu e o Pix existe: vale o que a consulta diz", async () => {
  const p = novoPix(); await efi.enviarPix(p); f.defeito = (x) => (x.caminho.startsWith("/v3") ? { status: 400, nome: "chave_favorecido_nao_encontrada" } : null); assert.equal((await efi.enviarPix(p)).situacao, "pago");
});
caso("situação nova ou rejeitada depois do aceite: a desconhecida espera, a rejeitada falha", async () => {
  const p = novoPix(); await efi.enviarPix(p); const e = f.envios.get(idEnvioDe(p.id));
  for (const [status, esperado] of [["EM_PROCESSAMENTO", "enviando"], ["ALGO_NOVO", "enviando"], ["NAO_REALIZADO", "falhou"]]) { e.status = status; assert.equal((await efi.consultarPix(p.id)).situacao, esperado); }
  e.idEnvio = "outro"; await assert.rejects(efi.consultarPix(p.id), /resposta-trocada/);
});
caso("aviso: sem o segredo certo é recusado; com ele, só diz para onde olhar", () => {
  const u = randomUUID(), cob = `cob-${u}`, pix = `pix-${u}-2`, bruto = JSON.stringify({ pix: [{ txid: txidDe(cob), valor: "999999.99", status: "CONCLUIDA" }, { txid: txidDe(cob) }, { gnExtras: { idEnvio: idEnvioDe(pix) }, status: "REALIZADO" }, { txid: "de-outro-lugar" }, null, { gnExtras: { idEnvio: "4" }, txid: txidDe(cob) }] });
  assert.deepEqual(efi.lerAviso({ bruto, segredo: "segredo-do-aviso-marcado" }), [{ tipo: "cobranca", id: cob }, { tipo: "pix", id: pix }]);
  for (const segredo of [undefined, "", "errado", "segredo-do-aviso-marcadO"]) assert.throws(() => efi.lerAviso({ bruto, segredo }), (e) => e.statusCode === 401);
  const ler = (b) => efi.lerAviso({ bruto: b, segredo: "segredo-do-aviso-marcado" });
  for (const vazio of ["{}", "null", '{"pix":"x"}', '{"evento":"teste_webhook"}']) assert.deepEqual(ler(vazio), []);
  assert.throws(() => ler("{"), (e) => e.code === "aviso-invalido"); assert.throws(() => ler(JSON.stringify({ pix: Array(501).fill({}) })), (e) => e.code === "aviso-invalido");
});
caso("o token é um só, é renovado quando a Efí o derruba, e credencial errada não fica insistindo", async () => {
  await Promise.all([efi.saldoNaConta(), efi.saldoNaConta(), efi.saldoNaConta()]); assert.equal(f.tokens, 1); f.valeToken = "t2"; assert.equal(await efi.saldoNaConta(), 100000); assert.equal(f.tokens, 2);
  const ruim = criarEfi({ ...f.credencial, clientSecret: "outro-segredo-marcado" }, f.opcoes); await assert.rejects(ruim.saldoNaConta(), (e) => e.codigo === "invalid_client"); ruim.fechar(); assert.equal(f.pedidos.filter((p) => p.includes("oauth")).length, 3);
});
caso("teste de conexão: aprova o certo, explica o errado, não move dinheiro", async () => {
  const bom = await efi.testarConexao(); assert.equal(bom.ok, true, JSON.stringify(bom)); assert.deepEqual(bom.itens.map((i) => i.item), ["entrada", "permissoes", "saldo", "chave"]);
  assert.equal([...f.cobs.values()].filter((c) => c.status === "ATIVA").length, 0); assert.equal(envios(), 0);
  const outro = async (credencial, item, texto) => { const e = criarEfi({ ...f.credencial, ...credencial }, f.opcoes), r = await e.testarConexao(); e.fechar(); assert.equal(r.ok, false); assert.match(r.itens.find((i) => i.item === item && !i.ok).texto, texto); };
  await outro({ clientSecret: "nada-disso-aqui" }, "entrada", /Client Secret/); await outro({ chavePix: "outra-chave" }, "chave", /desta conta/);
  f.escopos = f.escopos.filter((x) => x !== "pix.send"); await outro({}, "permissoes", /pix\.send/); f.defeito = () => "cair-antes"; await outro({}, "entrada", /não respondeu/);
});
caso("certificado: com senha abre, sem certificado a Efí nem atende", async () => {
  const comSenha = criarEfi({ ...f.credencial, certificado: certs.p12ComSenha, senhaCertificado: SENHA_P12 }, f.opcoes); assert.equal(await comSenha.saldoNaConta(), 100000); comSenha.fechar();
  await assert.rejects(fetch(`${f.opcoes.endereco}/v2/gn/saldo`));
});
caso("nenhum erro leva segredo, chave ou endereço", async () => {
  const erros = [], pegar = (p) => p.catch((e) => erros.push(e));
  for (const d of ["cair-antes", "504", "meio", { status: 400, nome: `valor ${CLIENTE.clientSecret}` }, { status: 401, nome: "x" }]) { f.defeito = () => d; await pegar(efi.enviarPix(novoPix())); await pegar(efi.saldoNaConta()); f.defeito = null; }
  await pegar(criarEfi({ ...f.credencial, clientSecret: "outro-segredo-marcado" }, f.opcoes).saldoNaConta());
  assert.equal(erros.length, 11); const tudo = erros.map((e) => `${e.stack} ${JSON.stringify(e)} ${e.cause}`).join("\n"); for (const s of [CLIENTE.clientSecret, CLIENTE.clientId, "outro-segredo-marcado", CHAVE, "52998224725", "127.0.0.1", "Bearer", "Basic"]) assert(!tudo.includes(s), s);
});
caso("desligada: o sistema ainda não conhece a Efí, e teste nunca fala com a de verdade", () => {
  assert.throws(() => provedorDe({ provedor: "efi" }), /desconhecido/); for (const ambiente of ["teste", "producao"]) assert.throws(() => criarEfi({ ...f.credencial, ambiente }), /nunca fala/);
  assert.throws(() => criarEfi(f.credencial, { endereco: "https://pix.api.efipay.com.br" }), /só nos testes/);
});
