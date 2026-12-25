/** A equipe troca o texto de cada aviso e por onde ele sai: o que é recusado, o que muda e o que nunca chega a quem está de fora. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { AVISOS, TEXTOS_AVISO } from "../../../src/config/conteudo/avisos.js";
import { FUNCOES_PADRAO } from "../../../src/config/funcoes.js";
import { distribuir } from "../../../src/features/avisos/avisos-distribuir.service.js";
import { entregar } from "../../../src/features/avisos/avisos-entregar.service.js";
import { avisar } from "../../../src/features/avisos/avisar.service.js";
import { regrasAgora } from "../../../src/features/regras/regras.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { adiantar } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarConteudo, trocarRegras } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const E = "/v1/equipe/avisos", ok = (r) => { assert.equal(r.status, 200, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const trocar = (n, modelo, novos) => trocarConteudo(n, "avisos", (v) => ({ ...v, [modelo]: { ...v[modelo], ...novos } }));
const nega = (r, campo, texto) => { assert.deepEqual([r.status, r.corpo.error, r.corpo.campo], [400, "dado-invalido", campo], JSON.stringify(r.corpo).slice(0, 300)); if (texto) assert.match(r.corpo.message ?? r.corpo.mensagem ?? "", texto); };
const sino = async (p) => (await p.n.get("/v1/avisos")).corpo.itens;
const comEmail = async (p) => { await p.conta.update({ preferencias: { ...p.conta.preferencias, canalEmail: true, canalCelular: true } }); return p; };
const mandar = async () => { while (await distribuir()); enviados.length = 0; adiantar(1000); await entregar(); return enviados.map((x) => x.assunto); };

test("recusa a palavra fraude, a taxa, o {dado} que não é do aviso, e desligar o obrigatório. Diz o campo", async () => {
  const { n } = await novaEquipe();
  for (const [modelo, campo, v] of [
    ["conta-em-verificacao", "texto", "Há suspeita de FRAUDE."], ["lugar-livre", "titulo", "Saiu por golpe"], ["documento-venceu", "texto", "O documento parece falsificado."], ["empresa-em-verificacao", "titulo", "Análise de fraude"],
    ["horas-confirmadas", "texto", "{missao}. A loja pagou 10% por cima."], ["perto", "texto", "{missao}. O Ponto União cobra dez por cento."], ["lugar-livre", "titulo", "{pessoa} saiu"], ["lugar-livre", "texto", "{missao}. {motivo}"], ["empresa-em-verificacao", "texto", "{motivo}"],
    ["suspensa-falta", "texto", "Você faltou."], ["turma-cancelada", "texto", "{turma}, {quando}."], ["perto", "titulo", ""], ["perto", "titulo", "<b>Oi</b>"], ["perto", "botao", "{missao}"], ["pix", "titulo", "Caiu R$ 200"], ["perto", "botao", "a".repeat(25)], ["perto", "email", "sim"],
    ["pix", "email", false], ["pix", "sino", true], ["chave-pix", "celular", false], ["lgpd-respondeu", "sino", false], ["lembrete", "sino", false],
  ]) nega(await trocar(n, modelo, { [campo]: v }), `${modelo}.${campo}`);
  assert.equal((await trocarConteudo(n, "avisos", ({ perto: _, ...v }) => v)).status, 400, "aviso não some"); assert.equal((await trocar(n, "perto", { whats: true })).status, 400);
  assert.equal(await M.ConteudoVersao.count({ where: { chave: "avisos", inicial: false } }), 0);
});
test("o aviso que já nasceu guarda o texto dele; o novo sai com o da equipe, no sino e no e-mail, e o histórico diz quem trocou", async () => {
  const { n, conta } = await novaEquipe(), a = await comEmail(await novoAutonomo()), novo = (chave) => avisar({ conta: a.conta.id, modelo: "dica-publicada", chave });
  await novo("um"); ok(await trocar(n, "dica-publicada", { titulo: "Sua dica saiu", texto: "Obrigado por ajudar.", botao: "Abrir o mural" })); await novo("dois");
  assert.deepEqual((await sino(a)).map((x) => [x.title, x.text]), [["Sua dica saiu", "Obrigado por ajudar."], ["Sua dica está no mural", "Outras pessoas já podem ver. O seu nome não aparece."]]);
  assert.deepEqual((await mandar()).toSorted(), ["Sua dica está no mural", "Sua dica saiu"]); const [velho, atual] = ["Sua dica está no mural", "Sua dica saiu"].map((t) => enviados.find((x) => x.assunto === t));
  assert.match(velho.texto, /Abrir o Ponto União/); assert.match(atual.texto, /Abrir o mural/);
  const eventos = await M.Evento.findAll({ order: [["em", "ASC"]] }); assert.equal(eventos[0].modelo, "dica-publicada"); assert.ok(eventos[1].conteudoVersao > eventos[0].conteudoVersao);
  const v = await M.ConteudoVersao.findOne({ where: { chave: "avisos", inicial: false } }); assert.deepEqual([v.por, v.motivo], [conta.id, "teste"]);
});
test("canal desligado: some só dali. O que já tinha nascido continua, e o obrigatório vai mesmo com o contrário gravado", async () => {
  const { n } = await novaEquipe(), a = await comEmail(await novoAutonomo()), um = (modelo, chave) => avisar({ conta: a.conta.id, modelo, chave }), canais = async () => (await M.Entrega.findAll()).map((x) => x.canal).toSorted();
  await um("camiseta-separada", "antes"); ok(await trocar(n, "camiseta-separada", { sino: false, email: false })); await um("camiseta-separada", "depois");
  assert.equal((await sino(a)).length, 1); while (await distribuir()); assert.deepEqual(await canais(), ["email", "push", "push"]);
  ok(await trocar(n, "camiseta-separada", { sino: true, email: true })); assert.equal((await sino(a)).length, 1, "religar não traz de volta o que nasceu desligado");
  await M.Entrega.destroy({ where: {} }); const ultima = await M.ConteudoVersao.max("versao");
  await M.ConteudoVersao.create({ versao: ultima + 1, chave: "avisos", inicial: false, mudancas: [], motivo: "teste", em: new Date(), valor: { ...TEXTOS_AVISO, "pix-voltou": { ...TEXTOS_AVISO["pix-voltou"], sino: false, celular: false, email: false } } });
  await um("pix-voltou", "pix"); while (await distribuir()); assert.deepEqual(await canais(), ["email", "push"]); assert.equal((await sino(a))[0].title, "O Pix voltou");
});
test("tudo desligado: ninguém recebe, e a tarefa que roda de novo não tenta outra vez", async () => {
  const { n } = await novaEquipe(), a = await comEmail(await novoAutonomo()); ok(await trocar(n, "dica-recusada", { sino: false, celular: false, email: false }));
  await avisar({ conta: a.conta.id, modelo: "dica-recusada", chave: "x" }); await avisar({ conta: a.conta.id, modelo: "dica-recusada", chave: "x" }); while (await distribuir());
  assert.equal(await M.Evento.count(), 1); assert.equal(await M.Entrega.count(), 0); assert.deepEqual(await sino(a), []);
});
test("aviso que muda o dia da pessoa: cada canal desliga, e um fica. Tudo desligado no banco, sobra o sino", async () => {
  const { n } = await novaEquipe(), a = await comEmail(await novoAutonomo()), nada = { sino: false, celular: false, email: false }, dados = { missao: "Caixa, Hoje, 8h às 12h" };
  for (const id of ["missao-cancelada", "reserva-cancelada", "suspensa-falta", "perdeu-lugar", "turma-horario", "lugar-livre"]) nega(await trocar(n, id, nada), `${id}.sino`);
  ok(await trocar(n, "reserva-cancelada", { sino: false, celular: false })); ok(await trocar(n, "reserva-cancelada", { titulo: "Reserva desfeita", sino: true, email: false }));
  await M.ConteudoVersao.create({ versao: (await M.ConteudoVersao.max("versao")) + 1, chave: "avisos", inicial: false, mudancas: [], motivo: "teste", em: new Date(), valor: { ...TEXTOS_AVISO, "reserva-cancelada": { ...TEXTOS_AVISO["reserva-cancelada"], ...nada } } });
  await avisar({ conta: a.conta.id, modelo: "reserva-cancelada", dados }); while (await distribuir()); assert.equal(await M.Entrega.count(), 0); assert.equal((await sino(a))[0].title, "Sua reserva foi cancelada");
});
test("o que o sino calcula na hora também muda de texto e desliga, para quem trabalha e para a loja", async () => {
  const { n } = await novaEquipe(), e = await novaEmpresa(), a = await novoAutonomo(), m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: 6, vagas: 3, pessoas: [[a.conta, "reservada"]] });
  const titulos = async (p) => (await sino(p)).filter((x) => x.mission === m.id).map((x) => x.title);
  assert.deepEqual([await titulos(a), await titulos(e)], [["Confirme sua presença"], ["Faltam 2 pessoas"]]);
  ok(await trocar(n, "presenca", { titulo: "Você vem?" })); ok(await trocar(n, "sino-faltam", { titulo: "Ainda precisa de {pessoas}" })); assert.deepEqual([await titulos(a), await titulos(e)], [["Você vem?"], ["Ainda precisa de 2 pessoas"]]);
  ok(await trocar(n, "presenca", { sino: false, celular: false })); ok(await trocar(n, "sino-faltam", { sino: false })); assert.deepEqual([await titulos(a), await titulos(e)], [[], []]);
});
test("cancelar reserva por verificação: a loja só lê que o lugar ficou livre, e o motivo não sai da equipe", async () => {
  const { n } = await novaEquipe(), e = await novaEmpresa(), a = await novoAutonomo(), m = await novaMissao({ empresa: e.empresa, unidade: e.unidades[0], emHoras: 48, pessoas: [[a.conta, "reservada"]] }), p = await M.Participacao.findOne({ where: { missaoId: m.id } });
  assert.deepEqual(ok(await n.post(`/v1/equipe/pessoas/${a.conta.id}/reservas/cancelar`, { reservas: [p.id], motivo: "Suspeita de fraude no documento enviado." })).canceladas, [p.id]);
  const eventos = await M.Evento.findAll(), loja = eventos.find((x) => x.empresaId), pessoa = eventos.find((x) => x.contaId === a.conta.id);
  assert.deepEqual([loja.modelo, loja.titulo, pessoa.modelo], ["lugar-livre", "Um lugar ficou livre", "reserva-cancelada"]); const nome = (await M.Autonomo.findByPk(a.conta.id)).nome.split(" ")[0];
  for (const x of eventos) assert.doesNotMatch(`${x.titulo} ${x.texto}`, /fraude|suspeita|documento/i); assert.ok(!`${loja.titulo} ${loja.texto}`.includes(nome));
});
test("motivo digitado na decisão que acusa, ou que conta a taxa a quem trabalha, é recusado e nada muda", async () => {
  const a = await novoAutonomo(), e = await novaEmpresa(), antes = await M.Evento.count(), missao = "Caixa, Hoje, 8h às 12h";
  for (const motivo of ["Houve fraude no registro.", "O documento foi adulterado."]) await assert.rejects(avisar({ conta: a.conta.id, modelo: "justificativa-negada", dados: { missao, motivo } }), (x) => x.statusCode === 400 && x.extra.campo === "motivo");
  await assert.rejects(avisar({ empresa: e.empresa.id, modelo: "falta-mantida", dados: { missao, pessoa: "Caio", motivo: "Foi golpe." } }), (x) => x.statusCode === 400);
  await assert.rejects(avisar({ conta: a.conta.id, modelo: "horas-revisadas", dados: { missao, motivo: "A loja paga 10% por cima." } }), (x) => x.statusCode === 400); assert.equal(await M.Evento.count(), antes);
  // A função que tem a própria taxa: a dela também não chega a quem trabalha.
  await trocarRegras({ FUNCOES: FUNCOES_PADRAO.map((f) => (f.id === "caixa" ? { ...f, regras: { TAXA_MISSAO_PCT: 13.37 } } : f)) });
  await assert.rejects(avisar({ conta: a.conta.id, modelo: "horas-revisadas", dados: { missao, motivo: "A loja paga 13,37% por cima." } }), (x) => x.statusCode === 400); assert.equal(await M.Evento.count(), antes);
  await avisar({ empresa: e.empresa.id, modelo: "conta-voltou-bloqueada", dados: { explicacao: "A conta está bloqueada. Motivo: fraude. Fale com o suporte." } }); assert.equal((await M.Evento.findOne()).texto, "A conta está bloqueada. Fale com o suporte.");
});
test("a taxa que só uma função tem também é recusada, no texto e no motivo", async () => {
  const { n } = await novaEquipe(), a = await novoAutonomo(), { FUNCOES } = (await regrasAgora()).valores, pct = { texto: "{missao}. A empresa paga 13% por cima." };
  ok(await trocar(n, "perto", pct)); await trocarRegras({ FUNCOES: FUNCOES.map((f) => (f.id === "caixa" ? { ...f, regras: { TAXA_MISSAO_PCT: 13 } } : f)) });
  nega(await trocar(n, "abriu", pct), "abriu.texto"); await assert.rejects(avisar({ conta: a.conta.id, modelo: "horas-revisadas", dados: { missao: "Caixa", motivo: "A loja paga 13% por cima." } }), (x) => x.statusCode === 400);
});
test("a lista diz o que cada aviso aceita, e a prévia mostra sino, celular e e-mail sem gravar nem mandar", async () => {
  const { n } = await novaEquipe(), { itens, versao } = ok(await n.get(E)); assert.ok(versao > 0); assert.deepEqual(itens.map((i) => i.modelo).toSorted(), Object.keys(AVISOS).toSorted());
  const de = (id) => itens.find((i) => i.modelo === id); assert.deepEqual([de("pix").obrigatorio, de("pix").canais.some((c) => c.desliga)], ["dinheiro", false]); assert.deepEqual(de("perto").canais.map((c) => [c.id, c.ligado, c.desliga]), [["sino", true, true], ["celular", true, true], ["email", true, true]]);
  const antes = await M.ConteudoVersao.count(), textos = { ...TEXTOS_AVISO.abriu, titulo: "Tem lugar!", email: false }, p = ok(await n.post(`${E}/abriu/previa`, { textos }));
  assert.deepEqual([p.sino.titulo, p.celular.titulo, p.email, p.celular.botao], ["Tem lugar!", "Tem lugar!", null, "Ver missão"]); assert.match(p.sino.texto, /^Operador de caixa, Amanhã/);
  assert.match(ok(await n.post(`${E}/abriu/previa`, {})).email.html, /Abriu um lugar/); assert.equal(ok(await n.post(`${E}/sino-pix/previa`, {})).celular, null);
  for (const id of Object.keys(AVISOS)) ok(await n.post(`${E}/${id}/previa`, {}));
  nega(await n.post(`${E}/abriu/previa`, { textos: { ...textos, titulo: "{valor}" } }), "abriu.titulo"); assert.equal((await n.post(`${E}/nada/previa`, {})).status, 400);
  const a = await novoAutonomo(); assert.equal((await a.n.get(E)).status, 401); assert.equal(await M.ConteudoVersao.count(), antes); assert.equal(enviados.length, 0); assert.equal(await M.Evento.count(), 0);
});
