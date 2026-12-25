/** Motivos, opções, documentos, recusas e limites: o que a equipe troca vale na hora, e o que já foi gravado fica com o nome da época. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarConteudo } from "../../apoio/index.js";
import { DOCUMENTOS } from "../../../src/config/conteudo/documentos.js";
import { justificar } from "../../../src/features/suspensao/suspensao.service.js";
import { agora } from "../../../src/utils/relogio.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { distribuir } from "../../../src/features/avisos/avisos-distribuir.service.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const nega = (r, campo, status = 400) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); assert.equal(r.corpo.campo, campo, JSON.stringify(r.corpo)); };
const mexer = (lista, id, novo) => (v) => ({ ...v, [lista]: v[lista].map((i) => (i.id === id ? { ...i, ...novo } : i)) });
const mais = (lista, item) => (v) => ({ ...v, [lista]: [...v[lista], { ligado: true, ...item }] });
const config = async () => ok(await navegador().get("/v1/config"));

test("item em uso não some: tirar é recusado, desligar some da escolha, e voltar atrás guarda desligado o que nasceu depois", async () => {
  const { n } = await novaEquipe(), antes = ok(await n.get("/v1/equipe/conteudos/opcoes"));
  nega(await trocarConteudo(n, "opcoes", (v) => ({ ...v, transporte: v.transporte.slice(1) })), "transporte", 422);
  ok(await trocarConteudo(n, "opcoes", mexer("transporte", "moto", { ligado: false }))); ok(await trocarConteudo(n, "opcoes", mais("transporte", { id: "patinete", nome: "Patinete" })));
  const c = await config(); assert.deepEqual(c.opcoes.transporte.map(([id]) => id), ["pe", "bicicleta", "onibus", "carro", "patinete"]); assert.deepEqual(c.desligados.transporte, [["moto", "Moto"]]);
  const agora = ok(await n.get("/v1/equipe/conteudos/opcoes"));
  const volta = ok(await n.post("/v1/equipe/conteudos/opcoes/voltar", { versao: antes.versao, base: agora.versao, motivo: "voltar" }));
  assert.deepEqual(volta.valor.transporte.map((i) => [i.id, i.ligado]), [["pe", true], ["bicicleta", true], ["onibus", true], ["moto", true], ["carro", true], ["patinete", false]]);
});
test("o painel recusa lista vazia, nome repetido, fixo desligado, grupo trocado, acusação e limite fora da faixa", async () => {
  const { n } = await novaEquipe();
  nega(await trocarConteudo(n, "opcoes", (v) => ({ ...v, transporte: v.transporte.map((i) => ({ ...i, ligado: false })) })), "transporte");
  nega(await trocarConteudo(n, "opcoes", mexer("transporte", "pe", { nome: "MOTO" })), "transporte.3.nome");
  nega(await trocarConteudo(n, "motivos", mexer("falta", "outro", { ligado: false })), "falta.5.ligado"); nega(await trocarConteudo(n, "documentos", mexer("autonomo", "selfie", { uso: "opcional" })), "autonomo.1.uso");
  nega(await trocarConteudo(n, "lgpd", mexer("pedidos", "apagar", { ligado: false })), "pedidos.2.ligado");
  nega(await trocarConteudo(n, "recusas", mexer("itens", "suspeita", { grupo: "envio" })), "itens.3.grupo", 422); nega(await trocarConteudo(n, "recusas", mexer("itens", "suspeita", { texto: "Achamos que é fraude." })), "itens.3.texto");
  nega(await trocarConteudo(n, "limites", (v) => ({ ...v, justificativa: 10 })), "justificativa");
});
test("perfil e empresa: opção desligada não entra, e quem já tinha continua com ela", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), b = await novoAutonomo(), g = await novaEmpresa(), de = (x, corpo) => x.n.patch("/v1/autonomo/perfil", corpo);
  ok(await de(a, { transporte: "moto" }));
  ok(await trocarConteudo(n, "opcoes", (v) => mexer("segmentos", "padaria", { ligado: false })(mexer("transporte", "moto", { ligado: false })(v))));
  nega(await de(b, { transporte: "moto" }), "transporte"); ok(await de(a, { transporte: "moto", bio: "Trabalho com caixa há anos." })); nega(await de(b, { transporte: "foguete" }), "transporte");
  nega(await g.n.patch("/v1/empresa", { segmento: "padaria" }), "segmento"); ok(await g.n.patch("/v1/empresa", { segmento: "mercado" }));
  ok(await trocarConteudo(n, "limites", (v) => ({ ...v, apresentacao: 40, experiencias: 1 })));
  nega(await de(a, { bio: "a".repeat(41) }), "bio"); nega(await de(a, { experiencias: ["Vendas", "Limpeza"] }), "experiencias"); assert.equal((await config()).limites.apresentacao, 40);
});
test("documento novo na lista já pode ser enviado; desligado, não; o enviado guarda o nome da época", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), nr = { id: "nr-35", nome: "Trabalho em altura", ajuda: "O certificado.", texto: "Envie o certificado.", tipo: "Certificado", soFoto: false };
  ok(await trocarConteudo(n, "documentos", (v) => ({ ...v, autonomo: [...v.autonomo, { ...nr, uso: "opcional" }] }))); assert.ok((await config()).documentos.autonomo.some((d) => d.id === "nr-35" && !("ligado" in d)));
  ok(await n.post(`/v1/equipe/contas/${a.conta.id}/documentos`, { documento: "Trabalho em altura", motivo: "Precisamos dele para a sua função." }));
  const d = await M.Documento.findOne({ where: { contaId: a.conta.id } }); assert.equal(d.tipo, "nr-35");
  await d.update({ situacao: "ok", pedido: false, enviadoEm: new Date(), aprovadoEm: new Date() });
  ok(await trocarConteudo(n, "documentos", mexer("autonomo", "nr-35", { soFoto: true }))); assert.equal((await config()).documentos.autonomo.find((x) => x.id === "nr-35").photo, true);
  ok(await trocarConteudo(n, "documentos", mexer("autonomo", "nr-35", { nome: "Curso de altura", uso: "desligado" })));
  const nomes = async (x) => ok(await x.n.get("/v1/documentos")).enviados.map((e) => e.name);
  assert.ok((await nomes(a)).includes("Trabalho em altura")); assert.ok(!(await nomes(await novoAutonomo())).some((x) => /altura/.test(x)), "desligado não aparece para quem nunca enviou");
  assert.equal(DOCUMENTOS.autonomo.find((x) => x.id === "nr-35").name, "Curso de altura");
});
test("aviso de documento sai com o texto do painel, com e sem prazo", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), pedir = (documento, ate) => n.post(`/v1/equipe/contas/${a.conta.id}/documentos`, { documento, motivo: "Falta este documento.", ate });
  ok(await trocarConteudo(n, "avisos", (v) => ({ ...v, "documento-pedido-prazo": { ...v["documento-pedido-prazo"], texto: "Mande até {data}, por favor." } })));
  ok(await pedir("Comprovante de endereço", "2099-01-10")); ok(await pedir("Certificado NR")); while (await distribuir());
  const e = await M.Evento.findAll({ where: { contaId: a.conta.id }, order: [["em", "ASC"]] });
  assert.deepEqual(e.map((x) => [x.modelo, x.texto]), [["documento-pedido-prazo", "Mande até 10/01, por favor."], ["documento-pedido", "Veja como enviar em Documentos."]]);
});
test("recusa criada no painel vale na hora: a pessoa lê o texto dela, e o alerta fica com o nome do dia", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), item = { id: "montagem", grupo: "fraude", nome: "Montagem", texto: "Não conseguimos aceitar. Fale com o suporte." };
  ok(await trocarConteudo(n, "recusas", mais("itens", item))); assert.ok(ok(await n.get("/v1/equipe/recusas")).itens.some((r) => r.id === "montagem" && r.devolve === false));
  const d = await M.Documento.create({ contaId: a.conta.id, tipo: "endereco", situacao: "analise", pedido: false, motivo: "", enviadoEm: new Date() });
  const decidir = (corpo) => n.post(`/v1/equipe/documentos/${d.id}/decisao`, { decisao: "recusar", ...corpo });
  nega(await decidir({ recusa: "montagem" }), "nota"); const r = ok(await decidir({ recusa: "montagem", nota: "A data foi montada por cima." })); assert.equal(r.motivo, item.texto);
  ok(await trocarConteudo(n, "recusas", mexer("itens", "montagem", { nome: "Outro nome", ligado: false })));
  const [alerta] = ok(await n.get("/v1/equipe/alertas")).itens; assert.deepEqual([alerta.recusa, alerta.recusaNome, alerta.docNome], ["montagem", "Montagem", "Comprovante de endereço"]);
  await d.update({ situacao: "analise" }); nega(await decidir({ recusa: "montagem", nota: "A data foi montada por cima." }), "recusa");
});
test("pedido sobre os dados: o texto novo vira o assunto, e o pedido antigo fica como estava", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), pedir = (tipo, texto = "") => a.n.post("/v1/lgpd/pedidos", { tipo, texto });
  ok(await pedir("acesso"), 201); ok(await trocarConteudo(n, "lgpd", mexer("pedidos", "acesso", { nome: "Ver meus dados" }))); ok(await trocarConteudo(n, "limites", (v) => ({ ...v, pedidoDosDados: 50 })));
  nega(await pedir("partilha", "a".repeat(51)), "texto"); nega(await pedir("inventado"), "tipo");
  assert.deepEqual((await M.Pedido.findAll({ where: { contaId: a.conta.id } })).map((p) => p.assunto), ["Saber o que vocês têm"]); assert.equal((await config()).lgpd.pedidos[0].name, "Ver meus dados");
});
test("motivos da falta e da nota: desligado não entra, o nome novo sai na tela, e o antigo guarda o do dia", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), e = await novaEmpresa(), quem = { conta: a.conta, autonomo: a.autonomo, feito: { em: agora() } };
  const m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: -30, pessoas: [[a.conta, "finalizada", { notaPessoa: 2, notaPessoaEm: agora() }]] }), p = await M.Participacao.findOne({ where: { missaoId: m.id } });
  const s = await M.Suspensao.create({ contaId: a.conta.id, participacaoId: p.id, motivo: "falta", desde: diaEm(agora()), ate: "2099-01-01", fimEm: new Date("2099-01-01") });
  await justificar(quem, { reason: "saude", text: "" });
  ok(await trocarConteudo(n, "motivos", (v) => mexer("falta", "saude", { nome: "Doença" })(mexer("falta", "erro", { ligado: false })(mexer("nota", "engano", { nome: "Nota trocada" })(v)))));
  assert.deepEqual([(await s.reload()).justificativa.nome, (await config()).motivos.falta[0]], ["Problema de saúde", ["saude", "Doença"]]);
  await assert.rejects(justificar(quem, { reason: "erro", text: "" }), (x) => x.statusCode === 400 && x.extra.campo === "reason");
  nega(await a.n.post(`/v1/avaliacoes/${p.id}/contestacao`, { motivo: "Inventado" }), "motivo");
  // O aplicativo que ainda não releu a lista manda o nome antigo.
  assert.equal(ok(await a.n.post(`/v1/avaliacoes/${p.id}/contestacao`, { motivo: "A nota foi por engano" }), 201).motivo, "Nota trocada");
});
