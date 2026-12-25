/** Conteúdo em versões: trocar, voltar, histórico, senha, taxa escrita à mão e o que cada registro guarda. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { EDITAVEL } from "../../../src/config/conteudo/index.js";
import { VERSAO_LEGAL } from "../../../src/config/regras.js";
import { conteudoAgora, conteudoDe } from "../../../src/features/conteudo/conteudos-ler.service.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { CNPJ, descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, SENHA, subir, trocarConteudo, trocarRegras } from "../../apoio/index.js";

const C = "/v1/equipe/conteudos";
before(subir); after(descer); beforeEach(limpar);
const equipeComSenha = async () => { const e = await novaEquipe(); await e.conta.update({ senhaHash: await guardarSenha(SENHA) }); return e; };
const config = async () => (await navegador().get("/v1/config")).corpo;
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const nega = (r, status, error, campo) => { assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo).slice(0, 400)); if (campo) assert.equal(r.corpo.campo, campo); return r.corpo; };
const legalPronto = (v, versao) => ({ ...JSON.parse(JSON.stringify(v).replace(/\[\[([^"[\]]+)\]\]/g, "$1")), versao, minuta: false });
const DONA = { razao: "Ponto União Serviços Ltda", cnpj: CNPJ, endereco: "Rua Um, 10, São Paulo" };

test("os valores iniciais do banco são os do código: mudou um, grave em uma migração nova", async () => {
  const { regras, funcoes, ...resto } = EDITAVEL;
  const linhas = await M.ConteudoVersao.findAll({ order: [["versao", "ASC"]], raw: true }), { site, sitemeta, ...ultimo } = Object.fromEntries(linhas.map((l) => [l.chave, l.valor]));
  // Chaves aposentadas, `telas`, `site` e `sitemeta`: a 101 e a 106 já gravaram, e versão de conteúdo não some. O código não lê mais.
  assert.ok(site && sitemeta && !("site" in EDITAVEL) && !("sitemeta" in EDITAVEL));
  assert.deepEqual(ultimo, { ...resto, telas: {} }, "use gravarInicial, de src/utils/conteudo-inicial.js"); assert.ok(linhas.every((l) => l.inicial));
});
test("trocar cria versão com antes, depois, quem, quando e motivo; voltar também cria, e nada some", async () => {
  const e = await novaEquipe(), antes = ok(await e.n.get(`${C}/frases`)); assert.deepEqual([antes.trocado, antes.por], [false, null]);
  const um = ok(await trocarConteudo(e.n, "frases", [{ id: "a", text: "Um." }], { motivo: "frase nova" })), dois = ok(await trocarConteudo(e.n, "frases", [{ id: "a", text: "Dois." }]));
  assert.ok(dois.versao > um.versao && um.versao > antes.versao); assert.deepEqual([um.trocado, um.por.id, um.motivo], [true, e.conta.id, "frase nova"]); assert.deepEqual(dois.mudancas, [{ campo: "a.text", antes: "Um.", depois: "Dois." }]);
  assert.deepEqual((await config()).vida.frases, [{ id: "a", text: "Dois." }]);
  const volta = ok(await e.n.post(`${C}/frases/voltar`, { versao: um.versao, base: dois.versao, motivo: "era melhor" })); assert.ok(volta.versao > dois.versao); assert.equal(volta.valor[0].text, "Um.");
  const h = ok(await e.n.get(`${C}/historico?chave=frases`)); assert.deepEqual(h.itens.map((x) => [x.versao, x.inicial]), [[volta.versao, false], [dois.versao, false], [um.versao, false], [antes.versao, true]]); assert.equal(h.itens[0].motivo, "era melhor"); assert.equal(h.itens[0].por.nome, e.conta.email);
  assert.equal(ok(await e.n.get(`${C}/historico?quem=${e.conta.id}`)).total, 3); assert.equal(ok(await e.n.get(`${C}/historico?ate=2020-01-01`)).total, 0);
  assert.equal(ok(await e.n.get(`${C}/frases?versao=${um.versao}`)).valor[0].text, "Um."); nega(await e.n.get(`${C}/duvidas?versao=${um.versao}`), 404, "nao-existe");
  const inicial = ok(await e.n.delete(`${C}/frases`, { base: volta.versao, motivo: "voltar ao começo" })); assert.deepEqual([inicial.trocado, inicial.valor], [false, antes.valor]);
  for (const s of ["UPDATE conteudos_versoes SET motivo = 'x'", "DELETE FROM conteudos_versoes", "TRUNCATE conteudos_versoes CASCADE"]) await assert.rejects(M.sequelize.query(s), /não muda nem some/, s);
  assert.equal(await M.Auditoria.count({ where: { acao: "conteudo.trocar", alvo: "frases" } }), 4);
});
test("base antiga recebe 409 com o que mudou; repetir o mesmo pedido não cria outra; sem mudança, 422; sem base ou motivo, 400", async () => {
  const e = await novaEquipe(), url = `${C}/frases`, { versao: base } = ok(await e.n.get(url)), valor = [{ id: "a", text: "Um." }];
  const um = ok(await e.n.put(url, { base, valor, motivo: "teste" })); assert.equal(ok(await e.n.put(url, { base, valor, motivo: "teste" })).versao, um.versao);
  const r = nega(await e.n.put(url, { base, valor: [{ id: "a", text: "Outro." }], motivo: "teste" }), 409, "conteudo-mudou"); assert.equal(r.versao, um.versao); assert.ok(r.mudancas.length);
  nega(await e.n.put(url, { base: um.versao, valor, motivo: "teste" }), 422, "nada-mudou"); nega(await e.n.put(url, { base: 99999, valor: [{ id: "a", text: "x" }], motivo: "teste" }), 400, "dado-invalido", "base");
  nega(await e.n.put(url, { valor, motivo: "teste" }), 400, "dado-invalido", "base"); nega(await e.n.put(url, { base: um.versao, valor }), 400, "dado-invalido", "motivo");
  // Outra chave tem a base dela: trocar frases não atrapalha quem edita as dicas.
  const dicas = ok(await e.n.get(`${C}/dicas`)); assert.ok(dicas.versao < um.versao); ok(await e.n.put(`${C}/dicas`, { base: dicas.versao, motivo: "teste", valor: dicas.valor.slice(1) }));
});
test("prévia: mostra o que muda e avisa do novo aceite e da senha, sem gravar", async () => {
  const e = await novaEquipe(), antes = await M.ConteudoVersao.count(), p = ok(await e.n.post(`${C}/empresa/previa`, { valor: { ...EDITAVEL.empresa, ...DONA } }));
  assert.deepEqual([p.pedeSenha, p.avisos.length, p.mudancas.length], [true, 1, 3]); assert.equal(ok(await e.n.post(`${C}/empresa/previa`, { valor: { ...EDITAVEL.empresa, papel: "Outra frase." } })).avisos.length, 0);
  nega(await e.n.post(`${C}/empresa/previa`, { valor: { ...EDITAVEL.empresa, cnpj: "11111111111111" } }), 400, "dado-invalido", "cnpj"); assert.equal(await M.ConteudoVersao.count(), antes);
});
test("contatos, empresa, encarregado e remetente pedem a senha; o resto não", async () => {
  const e = await equipeComSenha();
  for (const [chave, mudar] of [["contatos", { horario: "das 9h às 18h" }], ["empresa", { rodape: "Outra frase." }], ["privacidade", { encarregado: "Ana Souza" }], ["remetente", { nome: "Equipe" }]]) {
    nega(await trocarConteudo(e.n, chave, (v) => ({ ...v, ...mudar })), 422, "pede-senha", "senha"); nega(await trocarConteudo(e.n, chave, (v) => ({ ...v, ...mudar }), { senha: "errada" }), 422, "senha-incorreta", "senha");
    ok(await trocarConteudo(e.n, chave, (v) => ({ ...v, ...mudar }), { senha: SENHA }));
  }
  ok(await trocarConteudo(e.n, "frases", [{ id: "a", text: "x" }]));
  const guardado = JSON.stringify([await M.Auditoria.findAll({ raw: true }), await M.ConteudoVersao.findAll({ where: { inicial: false }, raw: true })]); assert.ok(!guardado.includes(SENHA), "a senha não fica em lugar nenhum");
});
test("contatos: aceita com máscara, guarda pronto para o link e recusa exemplo, rede falsa e número impossível", async () => {
  const e = await equipeComSenha(), enviar = (x) => trocarConteudo(e.n, "contatos", (v) => ({ ...v, ...x }), { senha: SENHA });
  for (const w of ["11 98765-4321", "+55 (11) 98765-4321", "5511987654321"]) { const r = await enviar({ whatsapp: w, horario: w }); assert.equal(ok(r).valor.whatsapp, "5511987654321"); }
  assert.equal(ok(await enviar({ whatsapp: "", telefone: "(11) 3333-4444", horario: "" })).valor.telefone, "1133334444");
  for (const [campo, v] of [["whatsapp", "98765-4321"], ["whatsapp", "(00) 00000-0000"], ["telefone", "123"], ["email", "ajuda@exemplo.com"], ["email", "x"], ["email", "a@b.com\r\nBcc: x@y.com"]]) nega(await enviar({ [campo]: v }), 400, "dado-invalido", campo);
  for (const url of ["http://instagram.com/x", "https://instagram.com.golpe.com/x", "https://x@instagram.com", "javascript:alert(1)", "https://1.1.1.1/x"]) assert.equal((await enviar({ redes: [{ rede: "instagram", url }] })).status, 400, url);
  ok(await enviar({ redes: [{ rede: "instagram", url: "https://www.instagram.com/pontouniao" }] }));
});
test("a taxa da empresa escrita à mão é recusada em qualquer texto público, com a frase pronta; outras porcentagens passam", async () => {
  const e = await equipeComSenha(); await trocarRegras({ TAXA_MISSAO_PCT: 13.37 });
  const duvida = (a, lado = "empresa") => trocarConteudo(e.n, "duvidas", (v) => { v[lado][0] = { q: "Quanto custa?", a }; return v; });
  for (const a of ["A taxa é 10%.", "A taxa é 10 %.", "Dez por cento.", "Hoje, 13,37%."]) { const r = nega(await duvida(a), 400, "dado-invalido", "empresa.0.a"); assert.equal(r.sugestao, "Você vê a taxa antes de publicar."); assert.ok(r.message.includes(r.sugestao)); }
  nega(await duvida("A loja paga 10%.", "trabalhar"), 400, "dado-invalido", "trabalhar.0.a");
  ok(await duvida("Antecipar custa 2%. Adicional de 10% à noite. {taxa}"));
  nega(await trocarConteudo(e.n, "legal", (v) => { v.versao = "3.0"; v.textos.termos.sections[0].body[0] = "Cobramos 10% de taxa."; return v; }), 400, "dado-invalido", "textos.termos.sections.0.body.0");
  nega(await trocarConteudo(e.n, "empresa", (v) => ({ ...v, nomeDaTaxa: "Taxa de 10%" })), 400, "dado-invalido", "nomeDaTaxa");
  nega(await trocarConteudo(e.n, "frases", [{ id: "a", text: "<img src=x onerror=alert(1)>" }]), 400, "dado-invalido", "0.text"); nega(await trocarConteudo(e.n, "frases", [{ id: "a", text: "Olá, {nome}" }]), 400, "dado-invalido", "0.text");
});
test("razão social ou CNPJ trocados pedem novo aceite; contato não, e aparece na hora até no termo já aceito", async () => {
  const e = await equipeComSenha(), a = await novoAutonomo(), aceitar = async () => ok(await a.n.post("/v1/termos/aceite", { versao: (await config()).legal.versao }));
  assert.match(JSON.stringify((await config()).legal.textos.termos), /\[\[razão social\]\]/); await aceitar();
  ok(await trocarConteudo(e.n, "contatos", (v) => ({ ...v, email: "ajuda@pontouniao.com.br" }), { senha: SENHA })); assert.equal(ok(await a.n.get("/v1/termos")).falta, false);
  const v = ok(await trocarConteudo(e.n, "empresa", (x) => ({ ...x, ...DONA }), { senha: SENHA })); assert.equal(v.avisos.length, 1);
  const t = ok(await a.n.get("/v1/termos")); assert.deepEqual([t.versao, t.falta], [`${VERSAO_LEGAL.split("-")[0]}-${v.versao}`, true]); assert.deepEqual(t.mudancas.map(([n]) => n), ["Quem responde pelo Ponto União"]);
  await aceitar(); assert.match(JSON.stringify((await config()).legal.textos.termos), /Ponto União Serviços Ltda, CNPJ 12\.ABC\.345\/01DE-35, com sede em Rua Um/);
  ok(await trocarConteudo(e.n, "empresa", (x) => ({ ...x, papel: "Outra frase." }), { senha: SENHA })); assert.equal(ok(await a.n.get("/v1/termos")).falta, false, "a frase do papel não pede aceite");
  // Junto com uma regra citada, as duas marcas ficam na versão, e só o que é novo aparece no resumo.
  const r = await trocarRegras({ CANCELA_ATE_H: 4 }), t2 = ok(await a.n.get("/v1/termos")); assert.ok(t2.versao.endsWith(`.${r}-${v.versao}`), t2.versao); assert.deepEqual(t2.mudancas.map(([n]) => n), ["Cancelar sem falta, antes do início"]);
  // O texto aceito em cada dia continua legível, com a empresa e as regras daquele dia e o contato de agora.
  const lista = t2.aceites; assert.equal(lista.length, 2); const [novo, velho] = await Promise.all(lista.map(async (x) => JSON.stringify(ok(await a.n.get(`/v1/termos/aceites/${x.id}`)))));
  assert.match(novo, /Ponto União Serviços Ltda/); assert.doesNotMatch(velho, /Ponto União Serviços Ltda/); for (const x of [novo, velho]) { assert.match(x, /ajuda@pontouniao/); assert.match(x, /até 2 horas antes do início/); assert.doesNotMatch(x, /\{[a-z_]+\}/); }
  nega(await (await novoAutonomo()).n.get(`/v1/termos/aceites/${lista[0].id}`), 404, "nao-existe");
});
test("minuta só sai com tudo preenchido, e depois disso razão social não pode ficar vazia", async () => {
  const e = await equipeComSenha(), publicar = (v) => trocarConteudo(e.n, "legal", (l) => legalPronto(l, v)); assert.equal((await config()).legal.minuta, true);
  nega(await publicar("1.0"), 422, "em-uso", "minuta"); ok(await trocarConteudo(e.n, "empresa", (x) => ({ ...x, ...DONA }), { senha: SENHA })); nega(await publicar("1.0"), 422, "em-uso", "minuta");
  ok(await trocarConteudo(e.n, "privacidade", { encarregado: "Ana Souza", email: "dados@pontouniao.com.br" }, { senha: SENHA })); ok(await publicar("1.0"));
  const { legal } = await config(); assert.deepEqual([legal.minuta, legal.versao], [false, "1.0"], "a empresa trocada antes do texto não sobe a versão dele"); assert.doesNotMatch(JSON.stringify(legal.textos), /\[\[(?!["[])/);
  nega(await trocarConteudo(e.n, "empresa", (x) => ({ ...x, cnpj: "" }), { senha: SENHA }), 422, "em-uso", "cnpj"); nega(await trocarConteudo(e.n, "privacidade", (x) => ({ ...x, email: "" }), { senha: SENHA }), 422, "em-uso", "email");
});
test("missão, fatura, aceite e os outros guardam a versão do dia: o antigo segue X, e o novo segue Y", async () => {
  const e = await novaEquipe(), loja = await novaEmpresa(), nova = () => novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0] }), X = [{ id: "a", text: "X" }], Y = [{ id: "a", text: "Y" }];
  const primeira = await nova(); ok(await trocarConteudo(e.n, "frases", X)); const m1 = await nova(); ok(await trocarConteudo(e.n, "frases", Y)); const m2 = await nova();
  const de = async (m) => conteudoDe("frases", (await m.reload()).conteudoVersao); assert.deepEqual(await de(primeira), EDITAVEL.frases); assert.deepEqual([await de(m1), await de(m2)], [X, Y]);
  // Quem mexe no que recebeu não estraga o próximo.
  (await de(m1))[0].text = "estragado"; assert.deepEqual(await de(m1), X);
  await assert.rejects(conteudoDe("frases", undefined), /sem conteudoVersao/); await assert.rejects(conteudoAgora("regras"), /regrasAgora/);
  const [colunas] = await M.sequelize.query("SELECT table_name AS t FROM information_schema.columns WHERE column_name = 'conteudo_versao' AND column_default LIKE 'conteudo_atual%' AND is_nullable = 'NO' ORDER BY 1");
  assert.deepEqual(colunas.map((c) => c.t), ["aceites", "alertas", "cadastros", "carteiras", "cobrancas", "comunidade_denuncias", "comunidade_itens", "comunidade_perfis", "documentos", "documentos_para_todos", "emails", "entregas", "faturas", "missoes", "pedidos", "repasses"]);
});
test("a base das duas áreas diz quando a configuração mudou", async () => {
  const e = await novaEquipe(), a = await novoAutonomo(), loja = await novaEmpresa(), base = async (n, area) => ok(await n.get(`/v1/${area}/base`)).configVersao;
  const antes = await base(a.n, "autonomo"); assert.equal(antes, (await config()).versao); ok(await trocarConteudo(e.n, "frases", [{ id: "a", text: "x" }]));
  const depois = (await config()).versao; assert.notEqual(antes, depois); assert.deepEqual([await base(a.n, "autonomo"), await base(loja.n, "empresa")], [depois, depois]);
});
test("curso que uma função pede não sai, e o relógio não muda a ordem das versões", async () => {
  const e = await novaEquipe(), extra = { id: "vendas", name: "Vendas", minutes: 3, points: ["Um."] }; ok(await trocarConteudo(e.n, "cursos", (v) => [...v, extra]));
  ok(await trocarConteudo(e.n, "funcoes", (v) => [...v, { id: "vendas", nome: "Vendas", centavos: 2000, curso: true }])); assert.notEqual((await trocarConteudo(e.n, "cursos", (v) => v.filter((c) => c.id !== "vendas"))).status, 200);
  adiantar(-864e5); ok(await trocarConteudo(e.n, "frases", [{ id: "a", text: "ontem" }])); adiantar(864e5); assert.equal((await conteudoAgora("frases")).valor[0].text, "ontem");
});
