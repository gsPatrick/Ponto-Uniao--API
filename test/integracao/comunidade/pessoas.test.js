/** A Comunidade feita pelas pessoas: entrar por escolha, só o que ela liga aparece, e a equipe cuida sem acusar. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import { PAPEL } from "../../../src/features/fotos/fotos.constants.js";
import { guardar } from "../../../src/providers/armazenamento/index.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarConteudo, trocarRegras } from "../../apoio/index.js";

const C = "/v1/comunidade", E = "/v1/equipe/comunidade";
before(subir); after(descer); beforeEach(async () => { await limpar(); await trocarRegras({ COMUNIDADE_LIGADA: true }); });
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo).slice(0, 400)); return r.corpo; };
const nega = (r, status, error) => { assert.deepEqual([r.status, r.corpo.error], [status, error], JSON.stringify(r.corpo).slice(0, 300)); return r.corpo; };
const NADA = { foto: false, lugar: false, funcoes: false, conquistas: false, pontos: true }, TUDO = { foto: true, lugar: true, funcoes: true, conquistas: true };
const entrar = async (p, extra = {}) => ok(await p.n.put(`${C}/eu`, { nome: "Lia", mostra: NADA, ...extra }));
const membro = async (extra, conta) => { const p = await novoAutonomo(conta); const eu = await entrar(p, extra); return { ...p, perfil: eu.perfil.id }; };
const ajustar = async (mudar) => ok(await trocarConteudo((await novaEquipe()).n, "comunidade", (v) => { mudar(v); return v; }));
const naHora = () => ajustar((v) => { v.publicacaoPassaAntes = false; });
const publicar = async (p, texto = "Bom dia, gente.", extra = {}) => ok(await p.n.post(`${C}/publicacoes`, { assunto: "conversa", texto, ...extra }), 201);
const mural = async (p, q = "") => ok(await p.n.get(`${C}/publicacoes${q}`)).itens;
const imagem = () => sharp({ create: { width: 900, height: 600, channels: 3, background: "#335577" } }).withExifMerge({ IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 33/1 0/1" } }).jpeg().toBuffer();
const avisosDe = async (p) => (await M.Evento.findAll({ where: { contaId: p.conta.id }, order: [["em", "ASC"]], raw: true })).map((e) => e.modelo);

test("entrar é escolha: antes, dá para ler e não para escrever; sair esconde tudo, e voltar mostra de novo", async () => {
  await naHora(); const a = await novoAutonomo({ nome: "Ana Beatriz Souza" }), b = await membro(); await publicar(b);
  const eu = ok(await a.n.get(`${C}/eu`)); assert.deepEqual([eu.entrou, eu.perfil, eu.sugestao, eu.pode], [false, null, "Ana", "publicar"]); assert.equal((await mural(a)).length, 1);
  nega(await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "Oi" }), 422, "comunidade-entrar");
  ok(await b.n.delete(`${C}/eu`)); assert.equal((await mural(a)).length, 0); nega(await a.n.get(`${C}/perfis/${b.perfil}`), 404, "nao-existe");
  await entrar(b); assert.equal((await mural(a)).length, 1);
});
test("só aparece o que a pessoa ligou, e nunca documento, contato, ganho, pontuação, loja nem o id da conta", async () => {
  await naHora(); const loja = await novaEmpresa(), a = await novoAutonomo({ nome: "Ana Beatriz Souza", endereco: "Rua Secreta, 9", contatoTelefone: "11977776666" }), b = await novoAutonomo();
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -48, pessoas: [[a.conta, "finalizada"]] });
  await entrar(a, { nome: "Bia", lugar: "Lapa", apresentacao: "Gosto de padaria." }); const eu = ok(await a.n.get(`${C}/eu`)).perfil;
  let p = ok(await b.n.get(`${C}/perfis/${eu.id}`)); assert.deepEqual([p.nome, p.lugar, p.funcoes, p.conquistas, p.foto], ["Bia", "", [], [], ""]);
  await entrar(a, { nome: "Bia", lugar: "Lapa", mostra: TUDO }); p = ok(await b.n.get(`${C}/perfis/${eu.id}`)); assert.deepEqual([p.lugar, p.funcoes.map((f) => f.id)], ["Lapa", ["caixa"]]);
  assert.deepEqual(Object.keys(p).toSorted(), ["apresentacao", "conquistas", "eu", "foto", "funcoes", "id", "lugar", "nome", "pontos"]);
  await publicar(a); const tudo = JSON.stringify([p, await mural(b)]);
  for (const proibido of [a.conta.id, a.conta.email, "Beatriz", "Souza", "Secreta", "11977776666", loja.empresa.nome, loja.empresa.id, "pontua", "Pix"]) assert.ok(!tudo.includes(proibido), proibido);
});
test("a foto do perfil só abre para quem escolheu mostrar; a da publicação sai sem a localização e só como imagem", async () => {
  await naHora(); const a = await membro(), b = await membro({ nome: "Caio" }), foto = await imagem(); assert.ok((await sharp(foto).metadata()).exif);
  for (const papel of [PAPEL[512], PAPEL[128]]) { const x = await M.Arquivo.create({ contaId: a.conta.id, papel, mime: "image/webp", situacao: "pronto" }); await guardar(x.id, foto); }
  nega(await b.n.get(`${C}/perfis/${a.perfil}/foto`), 404, "nao-existe"); await entrar(a, { mostra: { ...NADA, foto: true } });
  const { foto: endereco } = ok(await b.n.get(`${C}/perfis/${a.perfil}`)); assert.equal((await b.n.get(endereco)).status, 200); assert.equal((await navegador().get(endereco)).status, 401);
  const { id, enviarPara } = ok(await a.n.post(`${C}/fotos`), 201); assert.equal((await a.n.put(enviarPara, Buffer.from("%PDF-1.4 x"))).status, 400); ok(await a.n.put(enviarPara, foto));
  nega(await b.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "Roubada", foto: id }), 400, "dado-invalido");
  const p = await publicar(a, "Minha bancada", { foto: id }), r = await b.n.get(p.foto); assert.equal(r.status, 200); assert.equal((await sharp(r.corpo).metadata()).exif, undefined);
  nega(await b.n.get(`/v1/arquivos/${id}/conteudo`), 404, "nao-existe"); assert.equal((await a.n.delete(`${C}/itens/${p.id}`)).status, 204); assert.equal(await M.Arquivo.count({ where: { id } }), 0);
});
test("empresa e visitante não leem nada da Comunidade", async () => {
  const loja = await novaEmpresa(), a = await membro();
  for (const c of ["/eu", "/publicacoes", `/perfis/${a.perfil}`]) { assert.equal((await loja.n.get(C + c)).status, 401, c); assert.equal((await navegador().get(C + c)).status, 401, c); }
  for (const c of ["/fila"]) assert.equal((await a.n.get(E + c)).status, 401, c);
});
test("com aprovação antes, a publicação espera a equipe; aprovada, aparece e avisa; retirada, a pessoa lê o motivo e contesta uma vez", async () => {
  const e = await novaEquipe(), a = await membro(), b = await membro({ nome: "Caio" }), p = await publicar(a); assert.equal(p.situacao, "analise"); assert.equal((await mural(b)).length, 0); nega(await b.n.get(`${C}/publicacoes/${p.id}`), 404, "nao-existe");
  const f = ok(await e.n.get(`${E}/fila`)); assert.deepEqual([f.total, f.itens[0].id, f.itens[0].de.nome], [1, p.id, "Lia"]);
  ok(await e.n.post(`${E}/itens/${p.id}/decisao`, { decisao: "publicar" })); assert.equal((await mural(b)).length, 1);
  assert.equal((await e.n.post(`${E}/itens/${p.id}/decisao`, { decisao: "retirar" })).status, 400, "sem motivo não retira");
  ok(await e.n.post(`${E}/itens/${p.id}/decisao`, { decisao: "retirar", motivo: "Mostra o nome de uma loja." })); assert.equal((await mural(b)).length, 0);
  const [minha] = ok(await a.n.get(`${C}/eu`)).minhas; assert.deepEqual([minha.situacao, minha.motivo], ["retirada", "Mostra o nome de uma loja."]);
  ok(await a.n.post(`${C}/contestacoes`, { id: p.id, texto: "Não citei loja nenhuma." }), 201); nega(await a.n.post(`${C}/contestacoes`, { id: p.id, texto: "De novo, por favor." }), 409, "comunidade-ja-contestou"); nega(await b.n.post(`${C}/contestacoes`, { id: p.id, texto: "Não é minha, mas." }), 422, "comunidade-nada");
  assert.equal(ok(await e.n.get(`${E}/fila?filtro=contestacoes`)).total, 1); ok(await e.n.post(`${E}/itens/${p.id}/decisao`, { decisao: "publicar", motivo: "Tinha razão." })); assert.equal((await mural(b)).length, 1); assert.equal(ok(await e.n.get(`${E}/fila?filtro=contestacoes`)).total, 0);
  assert.deepEqual(await avisosDe(a), ["comunidade-publicada", "comunidade-retirada", "comunidade-voltou"]); assert.equal(await M.Auditoria.count({ where: { contaId: e.conta.id, alvo: p.id } }), 3);
});
test("denúncias escondem até a equipe olhar, sem dizer quem denunciou; repetir não conta duas vezes", async () => {
  await naHora(); const e = await novaEquipe(), a = await membro(), outros = []; for (const nome of ["Caio", "Duda", "Edu"]) outros.push(await membro({ nome }));
  const p = await publicar(a), denuncia = (n) => n.post(`${C}/denuncias`, { tipo: "item", id: p.id, motivo: "ofensa", texto: "Me ofendeu" });
  nega(await denuncia(a.n), 422, "comunidade-seu"); for (const x of [outros[0], outros[0], outros[1]]) assert.equal((await denuncia(x.n)).status, 204);
  assert.equal((await mural(outros[2])).length, 1); assert.equal((await denuncia(outros[2].n)).status, 204); assert.equal((await mural(outros[2])).length, 0);
  assert.ok(!/denunci|Caio|Duda|Edu/i.test(JSON.stringify(ok(await a.n.get(`${C}/eu`)))));
  const [f] = ok(await e.n.get(`${E}/fila?filtro=denuncias`)).itens; assert.equal(f.denuncias.length, 3); ok(await e.n.post(`${E}/itens/${p.id}/decisao`, { decisao: "publicar" })); assert.equal((await mural(outros[2])).length, 1); assert.equal(ok(await e.n.get(`${E}/fila?filtro=denuncias`)).total, 0);
});
test("nome, lugar, motivo desligado e quantas denúncias escondem seguem o painel", async () => {
  await naHora(); await ajustar((v) => { v.limites.nome = 10; v.limites.lugar = 10; v.limites.denunciasParaEsconder = 1; v.motivos[0].ligado = false; }); const a = await membro(), b = await membro({ nome: "Caio" }), p = await publicar(a);
  for (const extra of [{ nome: "a".repeat(11) }, { lugar: "a".repeat(11) }]) nega(await a.n.put(`${C}/eu`, { nome: "Lia", mostra: NADA, ...extra }), 400, "dado-invalido");
  nega(await b.n.post(`${C}/denuncias`, { tipo: "item", id: p.id, motivo: "ofensa" }), 400, "dado-invalido"); assert.equal((await mural(b)).length, 1);
  assert.equal((await b.n.post(`${C}/denuncias`, { tipo: "item", id: p.id, motivo: "outro" })).status, 204); assert.equal((await mural(b)).length, 0);
});
test("bloquear vale para os dois lados: um não vê, não comenta e não dá ponto ao que é do outro", async () => {
  await naHora(); const a = await membro(), b = await membro({ nome: "Caio" }), c = await membro({ nome: "Duda" }), p = await publicar(a), doC = await publicar(c); ok(await b.n.post(`${C}/publicacoes/${doC.id}/comentarios`, { texto: "Oi, Duda" }), 201);
  const eu = ok(await a.n.put(`${C}/perfis/${b.perfil}/bloqueio`)); assert.deepEqual(eu.bloqueadas, [{ id: b.perfil, nome: "Caio" }]);
  assert.deepEqual((await mural(b)).map((x) => x.id), [doC.id]); nega(await b.n.post(`${C}/publicacoes/${p.id}/comentarios`, { texto: "Oi" }), 404, "nao-existe"); nega(await b.n.put(`${C}/itens/${p.id}/ponto`), 404, "nao-existe"); nega(await b.n.get(`${C}/perfis/${a.perfil}`), 404, "nao-existe");
  assert.equal(ok(await a.n.get(`${C}/publicacoes/${doC.id}/comentarios`)).itens.length, 0); assert.equal((await mural(a)).find((x) => x.id === doC.id).comentarios, 0); assert.equal(ok(await c.n.get(`${C}/publicacoes/${doC.id}/comentarios`)).itens.length, 1);
  ok(await a.n.delete(`${C}/perfis/${b.perfil}/bloqueio`)); assert.equal((await mural(b)).length, 2); nega(await a.n.put(`${C}/perfis/${a.perfil}/bloqueio`), 422, "comunidade-seu");
});
test("suspensa, em verificação e desativada só leem, no começo; a equipe muda cada uma", async () => {
  await naHora(); const a = await membro(), b = await membro({ nome: "Caio" }); await publicar(b);
  const casos = {
    suspensa: [() => M.Suspensao.create({ contaId: a.conta.id, motivo: "falta", desde: "2026-01-01", ate: "2099-01-01", fimEm: new Date("2099-01-01") }), () => M.Suspensao.destroy({ where: { contaId: a.conta.id } })],
    desativada: [() => a.conta.update({ situacao: "desativada" }), () => a.conta.update({ situacao: "ativa" })],
  };
  casos.verificacao = [async () => M.Alerta.create({ contaId: a.conta.id, origem: "documento", alvo: a.conta.id, doc: "selfie", recusa: "suspeita", nota: "Teste da Comunidade.", trava: true, situacao: "aberto", abertoEm: new Date() }), () => M.Alerta.destroy({ where: { contaId: a.conta.id } })];
  for (const [nome, [liga, desliga]] of Object.entries(casos)) {
    await liga(); const eu = ok(await a.n.get(`${C}/eu`)); assert.equal(eu.pode, "ler", nome); assert.ok(eu.porque && !/fraude/i.test(eu.porque)); assert.ok((await mural(a)).some((x) => x.autor.nome === "Caio")); nega(await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "Oi" }), 422, "comunidade-so-leitura");
    await ajustar((v) => { v[nome] = "nada"; }); nega(await a.n.get(`${C}/publicacoes`), 422, "comunidade-fechada"); await ajustar((v) => { v[nome] = "publicar"; }); await publicar(a, `Oi, ${nome}`); await desliga();
  }
});
test("a equipe deixa um perfil só para ler: some, a pessoa sabe o motivo, sair e voltar não solta, e dá para contestar", async () => {
  await naHora(); const e = await novaEquipe(), a = await membro(), b = await membro({ nome: "Caio" }); await publicar(a);
  ok(await e.n.post(`${E}/perfis/${a.perfil}/decisao`, { decisao: "parar", motivo: "Propaganda repetida." })); assert.equal((await mural(b)).length, 0); const eu = ok(await a.n.get(`${C}/eu`)); assert.deepEqual([eu.pode, eu.porque], ["ler", "Propaganda repetida."]);
  ok(await a.n.delete(`${C}/eu`)); nega(await a.n.put(`${C}/eu`, { nome: "Lia", mostra: NADA }), 422, "comunidade-so-leitura"); ok(await a.n.post(`${C}/contestacoes`, { texto: "Foi engano, não vendo nada." }), 201);
  ok(await e.n.post(`${E}/perfis/${a.perfil}/decisao`, { decisao: "liberar" })); assert.equal((await mural(b)).length, 1); assert.deepEqual(await avisosDe(a), ["comunidade-parada", "comunidade-liberada"]);
});
test("tamanhos, limites e assuntos são os do painel; telefone, e-mail, documento, site e código não passam", async () => {
  await naHora(); const a = await membro(), b = await membro({ nome: "Caio" });
  for (const t of ["Me liga: (11) 98765-4321", "11 98765 4321", "98765-4321", "ana@mail.com.br", "529.982.247-25", "Veja em www.site.com", "golpe.com.br", "<b>Oi</b>", "   "]) nega(await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: t }), 400, "dado-invalido");
  for (const t of ["Fiz 10 missões em 2026.", "Das 14h às 18h, por R$ 80,00", "Trabalho das 08:00 às 12:00. Valeu"]) await publicar(a, t); nega(await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "a".repeat(501) }), 400, "dado-invalido");
  await ajustar((v) => { v.limites.publicacao = 50; v.limites.publicacoesPorDia = 4; v.assuntos[1].ligado = false; v.comFoto = false; });
  nega(await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "a".repeat(51) }), 400, "dado-invalido"); nega(await a.n.post(`${C}/publicacoes`, { assunto: "chegada", texto: "Oi" }), 400, "dado-invalido"); nega(await a.n.post(`${C}/fotos`), 422, "comunidade-sem-foto");
  const p = await publicar(a, "A quarta"); nega(await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "A quinta" }), 429, "muitas-tentativas");
  const c = (await navegador().get("/v1/config")).corpo.comunidade; assert.equal(c.limites.publicacao, 50); assert.ok(!("denunciasParaEsconder" in c.limites)); assert.ok(c.dicas.length, "as dicas da equipe continuam");
  await ajustar((v) => { v.missoesParaPublicar = 2; v.limites.publicacoesPorDia = 90; }); nega(await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "Oi" }), 422, "comunidade-missoes");
});
test("o mural vem em partes sem repetir nem pular, mesmo com gente publicando; comentário avisa o dono uma vez por dia", async () => {
  await naHora(); await ajustar((v) => { v.limites.publicacoesPorDia = 90; }); const a = await membro(), b = await membro({ nome: "Caio" }); for (let i = 0; i < 5; i++) await publicar(a, `Número ${i}`);
  const um = ok(await b.n.get(`${C}/publicacoes?limite=2`)); await publicar(a, "Nova no meio"); const dois = ok(await b.n.get(`${C}/publicacoes?limite=2&cursor=${um.proximo}`)), tres = ok(await b.n.get(`${C}/publicacoes?limite=2&cursor=${dois.proximo}`));
  assert.deepEqual([...um.itens, ...dois.itens, ...tres.itens].map((x) => x.texto), [4, 3, 2, 1, 0].map((i) => `Número ${i}`)); assert.equal(tres.proximo, null); assert.equal((await mural(b, `?perfil=${a.perfil}`)).length, 6); assert.equal((await mural(b, "?assunto=dinheiro")).length, 0);
  const [p] = um.itens; for (const t of ["Boa!", "Também fui"]) ok(await b.n.post(`${C}/publicacoes/${p.id}/comentarios`, { texto: t }), 201); ok(await a.n.post(`${C}/publicacoes/${p.id}/comentarios`, { texto: "Obrigada" }), 201);
  assert.deepEqual(await avisosDe(a), ["comunidade-comentou"]); assert.equal(ok(await b.n.get(`${C}/publicacoes/${p.id}`)).comentarios, 3);
});
test("desligada no painel, ninguém publica nem comenta; ler, apagar, sair e denunciar continuam", async () => {
  await naHora(); const a = await membro(), b = await membro({ nome: "Caio" }), p = await publicar(a), q = await publicar(b); await trocarRegras({ COMUNIDADE_LIGADA: false });
  nega(await a.n.post(`${C}/publicacoes`, { assunto: "conversa", texto: "Oi" }), 422, "modulo-desligado"); assert.equal((await mural(b)).length, 2); assert.equal((await b.n.post(`${C}/denuncias`, { tipo: "item", id: p.id, motivo: "outro" })).status, 204); assert.equal((await b.n.delete(`${C}/itens/${q.id}`)).status, 204); ok(await b.n.delete(`${C}/eu`));
});
test("a cópia dos dados traz a Comunidade, e a conta excluída some com nome, foto e textos", async () => {
  await naHora(); const { copiaAutonomo } = await import("../../../src/features/lgpd/copia-autonomo.service.js"), { apagarDados } = await import("../../../src/features/conta-encerrar/apagar-dados.service.js");
  const a = await membro(), b = await membro({ nome: "Caio" }), p = await publicar(a, "Texto da Lia"), q = await publicar(b); ok(await a.n.post(`${C}/publicacoes/${q.id}/comentarios`, { texto: "Comentário da Lia" }), 201); assert.equal((await b.n.post(`${C}/denuncias`, { tipo: "item", id: p.id, motivo: "ofensa", texto: "segredo do Caio" })).status, 204);
  const { dados } = await copiaAutonomo(a.conta); assert.equal(dados.comunidade.itens.length, 2); assert.ok(!JSON.stringify(dados.comunidade).includes("segredo do Caio"));
  await M.sequelize.transaction((t) => apagarDados(a.conta, null, t)); assert.deepEqual((await mural(b)).map((x) => x.id), [q.id]); assert.equal(ok(await b.n.get(`${C}/publicacoes/${q.id}`)).comentarios, 0);
  for (const t of ["perfis", "itens", "pontos"]) assert.equal((await M.sequelize.query(`SELECT count(*)::int AS n FROM comunidade_${t} WHERE conta_id = '${a.conta.id}'`))[0][0].n, 0, t);
});
test("id que não existe, de outra pessoa, apagado ou malformado: 404 ou 400 em toda rota, nunca 500", async () => {
  await naHora(); const e = await novaEquipe(), a = await membro(), b = await membro({ nome: "Caio" }), viva = await publicar(b, "Sem foto"), morta = await publicar(b); assert.equal((await b.n.delete(`${C}/itens/${morta.id}`)).status, 204);
  const comentario = ok(await b.n.post(`${C}/publicacoes/${viva.id}/comentarios`, { texto: "Oi" }), 201), nada = "00000000-0000-4000-8000-000000000000";
  const daPessoa = (id) => [
    ["get", `/publicacoes/${id}`], ["get", `/publicacoes/${id}/foto`], ["get", `/publicacoes/${id}/comentarios`], ["post", `/publicacoes/${id}/comentarios`, { texto: "Oi" }], ["put", `/itens/${id}/ponto`], ["delete", `/itens/${id}/ponto`], ["delete", `/itens/${id}`],
    ["get", `/perfis/${id}`], ["get", `/perfis/${id}/foto`], ["put", `/perfis/${id}/bloqueio`], ["delete", `/perfis/${id}/bloqueio`], ["post", "/denuncias", { tipo: "item", id, motivo: "outro" }], ["post", "/denuncias", { tipo: "perfil", id, motivo: "outro" }],
  ];
  const daEquipe = (id) => [["get", `/itens/${id}/foto`], ["post", `/itens/${id}/decisao`, { decisao: "retirar", motivo: "Teste" }], ["post", `/perfis/${id}/decisao`, { decisao: "parar", motivo: "Teste" }]];
  for (const [id, status] of [[nada, 404], [morta.id, 404], ["abc", 400]]) {
    for (const [m, c, corpo] of daPessoa(id)) assert.equal((await a.n[m](C + c, corpo)).status, status, `${m} ${c}`);
    for (const [m, c, corpo] of daEquipe(id)) assert.equal((await e.n[m](E + c, corpo)).status, status, `equipe ${m} ${c}`);
    assert.equal((await a.n.post(`${C}/contestacoes`, { id, texto: "Quero que olhem de novo." })).status, status === 400 ? 400 : 422);
  }
  // Existe, mas não serve: sem foto, comentário no lugar da publicação e o que é de outra pessoa.
  for (const c of [`/publicacoes/${viva.id}/foto`, `/publicacoes/${comentario.id}`, `/perfis/${viva.id}`]) assert.equal((await a.n.get(C + c)).status, 404, c);
  for (const id of [viva.id, comentario.id]) { assert.equal((await e.n.get(`${E}/itens/${id}/foto`)).status, 404); assert.equal((await a.n.delete(`${C}/itens/${id}`)).status, 404); }
  assert.equal((await mural(a)).length, 1); assert.equal(await M.ComunidadeItem.count(), 2);
});
