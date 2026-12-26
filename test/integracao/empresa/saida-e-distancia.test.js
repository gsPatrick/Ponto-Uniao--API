/** Distância pelo CEP, conta inativada por suspensão e encerramento da empresa inteira. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { CNPJ, contaNova, CPF, descer, entrarComo, fora, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, SENHA, subir } from "../../apoio/index.js";
import { sequelize } from "../../../src/models/index.js";
import { enviados } from "../../../src/providers/email/index.js";
import { posicionarPendentes } from "../../../src/features/consultas/posicao.service.js";
import { terminarExclusoes } from "../../../src/features/conta-encerrar/excluir.service.js";
import { terminarEncerramentos } from "../../../src/features/empresa-encerrar/encerrar.service.js";
import { concluirCadastro } from "../../../src/features/cadastro/cadastro-concluir.service.js";
import { lancar } from "../../../src/features/saldo/saldo-lancar.service.js";
import { cifrarTexto, guardarSenha, indice } from "../../../src/utils/cripto.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { diaEm, somarDias } from "../../../src/utils/tempo.js";

const HASH = await guardarSenha(SENHA), DIA = 864e5;
const EXCLUIR = { senha: SENHA, confirmacao: "excluir" }, ENCERRAR = { senha: SENHA, confirmacao: "Encerrar" };
const PAULISTA = "01310100", FARIA = "04538133", CAMPINAS = "13010111";
const POSICOES = { [PAULISTA]: [-23.5632188, -46.6542596], [FARIA]: [-23.59182, -46.68091], [CAMPINAS]: [-22.9036552, -47.0591402] };
const comSenha = async (x) => { await x.conta.update({ senhaHash: HASH }); return x; };
const suspender = (contaId, dias = 5) => M.Suspensao.create({ contaId, desde: diaEm(agora()), ate: somarDias(diaEm(agora()), dias) });
before(subir); after(descer); beforeEach(async () => { await limpar(); fora.posicoes = POSICOES; });

test("distância: vem do CEP da rua, dos dois lados, e só o CEP sai daqui", async () => {
  const loja = await novaEmpresa(), p = await novoAutonomo();
  const u = (await loja.n.post("/v1/empresa/unidades", { nome: "Faria Lima", cep: "04538-133", endereco: "Av. Faria Lima, 3000, Itaim" })).corpo;
  const m = await novaMissao({ empresa: loja.empresa, unidade: await M.Unidade.findByPk(u.id) });
  assert.equal((await p.n.get(`/v1/autonomo/missoes/${m.id}`)).corpo.km, null, "sem endereço, sem distância inventada");
  await M.Missao.update(await M.Unidade.findByPk(u.id).then(({ latitude, longitude }) => ({ latitude, longitude })), { where: { id: m.id } });
  const r = await p.n.patch("/v1/autonomo/perfil", { endereco: "Av. Paulista, 900, Bela Vista", cep: "01310-100" });
  assert.equal(r.status, 200); assert.equal(r.corpo.cep, "01310-100");
  const { km } = (await p.n.get(`/v1/autonomo/missoes/${m.id}`)).corpo; assert.equal(km, 4.2);
  assert.ok(fora.perguntas.every((x) => /\/json\/\d{8}$/.test(x)));
  // endereço novo sem CEP: melhor sem distância que com a errada
  await p.n.patch("/v1/autonomo/perfil", { endereco: "Outra rua, 10, Centro" });
  assert.equal((await p.n.get(`/v1/autonomo/missoes/${m.id}`)).corpo.km, null);
  await p.n.patch("/v1/autonomo/perfil", { cep: "13010-111" }); assert.ok((await p.n.get(`/v1/autonomo/missoes/${m.id}`)).corpo.km > 80);
});
test("distância: serviço fora do ar não impede salvar; a tarefa completa pessoa, unidade e missão já publicada", async () => {
  fora.posicaoFora = true;
  const loja = await novaEmpresa(), p = await novoAutonomo();
  assert.equal((await p.n.patch("/v1/autonomo/perfil", { endereco: "Av. Paulista, 900", cep: PAULISTA })).status, 200);
  const u = (await loja.n.post("/v1/empresa/unidades", { nome: "Faria", cep: FARIA, endereco: "Av. Faria Lima, 3000" })).corpo;
  const m = await novaMissao({ empresa: loja.empresa, unidade: await M.Unidade.findByPk(u.id) });
  await assert.rejects(posicionarPendentes()); fora.posicaoFora = false; await posicionarPendentes();
  assert.equal((await p.n.get(`/v1/autonomo/missoes/${m.id}`)).corpo.km, 4.2);
  const antes = fora.perguntas.length; await posicionarPendentes(); await (await novoAutonomo()).n.patch("/v1/autonomo/perfil", { cep: PAULISTA }); assert.equal(fora.perguntas.length, antes, "CEP já visto não é perguntado de novo");
  await p.n.patch("/v1/autonomo/perfil", { cep: "99999999" }); const n = fora.perguntas.length; await posicionarPendentes(); assert.equal(fora.perguntas.length, n, "CEP desconhecido espera 30 dias");
});
test("cidade: CEP guardado antes de a API pedir a cidade é completado uma vez, e serviço fora do ar não apaga a posição", async () => {
  await sequelize.query(`INSERT INTO posicoes_cep (cep, latitude, longitude, em) VALUES ('${PAULISTA}', -23.5632188, -46.6542596, now())`);
  const ler = async () => (await sequelize.query("SELECT latitude, cidade, uf FROM posicoes_cep"))[0][0];
  fora.posicaoFora = true; await posicionarPendentes(); assert.deepEqual([Number((await ler()).latitude), (await ler()).cidade], [-23.5632188, null]);
  fora.posicaoFora = false; await posicionarPendentes(); const n = fora.perguntas.length; assert.equal(typeof (await ler()).cidade, "string"); await posicionarPendentes(); assert.equal(fora.perguntas.length, n);
});
test("distância: o cadastro completo já leva o CEP", async () => {
  const { n } = await contaNova(); assert.ok(n);
  const conta = await M.Conta.findOne(); const c = await M.Cadastro.findByPk(conta.id);
  await c.update({ status: "aprovado", dados: { nome: "Ana Lima", celular: "11999990000", rua: "Av. Paulista", numero: "900", bairro: "Bela Vista", cidade: "São Paulo", uf: "SP", cep: "01310-100", pixTipo: "cpf" } });
  await concluirCadastro(conta); const a = await M.Autonomo.findByPk(conta.id);
  assert.equal(a.cep, PAULISTA); assert.equal(a.latitude, POSICOES[PAULISTA][0]);
});

test("suspenso exclui a conta: ela fica inativada, ninguém entra e o CPF não serve para outra", async () => {
  const p = await comSenha(await novoAutonomo()); await p.conta.update({ cpfIndice: indice("52998224725") }); const s = await suspender(p.conta.id);
  const r = await p.n.post("/v1/conta/excluir", EXCLUIR); assert.equal(r.status, 200); assert.deepEqual(r.corpo, { situacao: "inativada", ate: s.ate });
  assert.equal((await p.n.get("/v1/autonomo/base")).status, 401);
  const entrar = await navegador().post("/v1/acesso/entrar", { email: p.conta.email, senha: SENHA }); assert.equal(entrar.status, 403); assert.equal(entrar.corpo.error, "conta-suspensa"); assert.match(entrar.corpo.message, /suspensa até \d\d\/\d\d/);
  assert.equal((await navegador().post("/v1/acesso/entrar", { email: p.conta.email, senha: "errada-errada" })).status, 401, "sem a senha, nada é dito");
  for (const nova of [await navegador().post("/v1/acesso/cpf", { cpf: CPF }), (await contaNova({ email: "outro@exemplo.com" })).r]) { assert.equal(nova.status, 409); assert.equal(nova.corpo.error, "conta-suspensa"); assert.doesNotMatch(nova.corpo.message, /\d/); }
  await terminarExclusoes(); assert.equal((await M.Conta.findByPk(p.conta.id)).excluidaEm, null, "ainda suspensa");
  adiantar(6 * DIA); await terminarExclusoes();
  const depois = await M.Conta.findByPk(p.conta.id); assert.ok(depois.excluidaEm); assert.equal(depois.cpfIndice, null); assert.equal((await M.Autonomo.findByPk(p.conta.id)).nome, "Conta excluída");
  assert.equal((await contaNova({ email: "outro@exemplo.com" })).r.status, 200, "terminou a suspensão, o CPF fica livre");
});
test("conta desativada pela equipe: inativada sem prazo, até a equipe reativar", async () => {
  const p = await comSenha(await novoAutonomo()), eq = await novaEquipe();
  await eq.n.post(`/v1/equipe/contas/autonomo/${p.conta.id}/situacao`, { situacao: "desativada", motivo: "Documento de outra pessoa." });
  assert.deepEqual((await p.n.post("/v1/conta/excluir", EXCLUIR)).corpo, { situacao: "inativada", ate: null });
  adiantar(90 * DIA); await terminarExclusoes(); assert.equal((await M.Conta.findByPk(p.conta.id)).excluidaEm, null);
  const eq2 = await entrarComo(eq.conta); assert.ok((await eq2.get("/v1/equipe/contas?area=autonomo")).corpo.itens[0].saidaPedidaEm);
  await eq2.post(`/v1/equipe/contas/autonomo/${p.conta.id}/situacao`, { situacao: "ativa" }); await terminarExclusoes(); assert.ok((await M.Conta.findByPk(p.conta.id)).excluidaEm);
});
test("sem suspensão, excluir continua apagando na hora", async () => {
  const p = await comSenha(await novoAutonomo()); await suspender(p.conta.id, 0);
  assert.equal((await p.n.post("/v1/conta/excluir", EXCLUIR)).status, 204); assert.ok((await M.Conta.findByPk(p.conta.id)).excluidaEm);
});

test("encerrar: só o Responsável, com senha e palavra, e sem missão nem horas em aberto", async () => {
  const loja = await comSenha(await novaEmpresa()), url = "/v1/empresa/encerramento", [unidade] = loja.unidades, p = await novoAutonomo();
  const gerente = await comSenha(await novoGestor(loja.empresa, "gerente")); assert.equal((await gerente.n.post(url, ENCERRAR)).status, 403);
  assert.equal((await loja.n.post(url, { ...ENCERRAR, senha: "errada-errada" })).status, 422); assert.equal((await loja.n.post(url, { ...ENCERRAR, confirmacao: "sim" })).status, 400);
  const m = await novaMissao({ empresa: loja.empresa, unidade }); let r = await loja.n.post(url, ENCERRAR); assert.equal(r.status, 422); assert.equal(r.corpo.pendencias[0].id, "missao");
  await m.update({ canceladaEm: agora() }); await novaMissao({ empresa: loja.empresa, unidade, emHoras: -10, pessoas: [[p.conta, "finalizada", { valorCentavos: 8000 }]] });
  r = await loja.n.post(url, ENCERRAR); assert.deepEqual([r.status, r.corpo.pendencias[0].id], [422, "horas"]); assert.equal((await loja.n.get(url)).corpo.podePedir, false);
});
test("encerrar sem dívida: some na hora, com todos os gestores, e o CNPJ fica livre", async () => {
  const loja = await comSenha(await novaEmpresa({ cnpj: "12ABC34501DE35" })), outro = await novoGestor(loja.empresa, "gerente"), p = await novoAutonomo();
  await M.Gestor.create({ empresaId: loja.empresa.id, nome: "Convidada", email: "convidada@exemplo.com", papel: "gerente", conviteHash: "h", conviteVenceEm: agora() });
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -100, pagaAntes: true, pessoas: [[p.conta, "finalizada", { valorCentavos: 8000, horasOkEm: agora() }]] });
  const logo = await M.Arquivo.create({ contaId: loja.conta.id, papel: `logo:${loja.empresa.id}:foto`, mime: "image/webp", situacao: "pronto" }); const contrato = await M.Arquivo.create({ contaId: loja.conta.id, papel: "contrato", mime: "application/pdf", situacao: "pronto" });
  const r = await loja.n.post("/v1/empresa/encerramento", ENCERRAR); assert.equal(r.status, 200); assert.equal(r.corpo.situacao, "encerrada");
  for (const n of [loja.n, outro.n]) assert.equal((await n.get("/v1/empresa")).status, 401);
  assert.equal(await M.Gestor.count({ where: { removidoEm: null } }), 0); assert.equal(await M.Gestor.count({ where: { nome: "Convidada" } }), 0); assert.equal(await M.Unidade.count({ where: { removidaEm: null } }), 0);
  assert.equal(await M.Arquivo.count({ where: { id: logo.id } }), 0); assert.equal(await M.Arquivo.count({ where: { id: contrato.id } }), 1);
  assert.equal((await p.n.get("/v1/autonomo/missoes/historico")).status, 200); assert.equal(await M.Participacao.count(), 1, "a história da pessoa fica");
  assert.ok(enviados.some((e) => e.para === loja.conta.email && /encerrada/.test(e.assunto)));
  assert.equal((await navegador().post("/v1/acesso/cnpj", { cnpj: CNPJ })).status, 200); assert.equal((await contaNova({ tipo: "empresa" })).r.status, 200);
});
test("encerrar com horas do mês: fecha a última fatura, para de publicar e termina quando ela é paga", async () => {
  const loja = await comSenha(await novaEmpresa()), [unidade] = loja.unidades, p = await novoAutonomo(), url = "/v1/empresa/encerramento";
  await novaMissao({ empresa: loja.empresa, unidade, emHoras: -6, pessoas: [[p.conta, "finalizada", { valorCentavos: 8000, horasOkEm: agora() }]] });
  const r = await loja.n.post(url, ENCERRAR); assert.equal(r.corpo.situacao, "pedido"); assert.deepEqual(r.corpo.pendencias.map((x) => x.id), ["fatura"]);
  const f = await M.Fatura.findOne(); assert.equal(f.totalCentavos, 8000); assert.equal((await loja.n.post(url, ENCERRAR)).status, 409);
  const nova = { roleId: "caixa", days: [somarDias(diaEm(agora()), 2)], start: 9, hours: 4, seats: 1, unit: unidade.id };
  const publicar = await loja.n.post("/v1/empresa/missoes", nova); assert.equal(publicar.corpo.error, "empresa-encerrando", JSON.stringify(publicar.corpo));
  assert.equal((await loja.n.post("/v1/empresa/saldo/recargas", { unit: unidade.id, value: 200, method: "Pix" })).corpo.error, "empresa-encerrando");
  await terminarEncerramentos(); assert.equal((await loja.empresa.reload()).situacao, "ativa");
  await f.update({ situacao: "paga", pagaEm: agora(), metodo: "pix" }); await terminarEncerramentos(); assert.equal((await loja.empresa.reload()).situacao, "encerrada"); assert.equal((await M.Fatura.findByPk(f.id)).totalCentavos, 8000);
});
test("encerrar com saldo: a equipe devolve o valor exato e a empresa se encerra", async () => {
  const loja = await comSenha(await novaEmpresa({ unidades: ["Centro", "Norte"], modo: "saldo" })), eq = await novaEquipe();
  for (const [i, u] of loja.unidades.entries()) await M.sequelize.transaction((t) => lancar({ unidadeId: u.id, tipo: "recarga", centavos: 5000 * (i + 1), texto: "Recarga", chave: `r${i}` }, t));
  const url = `/v1/equipe/empresas/${loja.empresa.id}`; assert.equal((await eq.n.post(`${url}/devolucao`, { valor: 150, comprovante: "Pix E1" })).status, 422);
  assert.deepEqual((await loja.n.post("/v1/empresa/encerramento", ENCERRAR)).corpo.pendencias.map((x) => x.id), ["saldo"]);
  const errado = await eq.n.post(`${url}/devolucao`, { valor: 100, comprovante: "Pix E1" }); assert.equal(errado.status, 409); assert.match(errado.corpo.message, /150,00/);
  const juntos = await Promise.all([1, 2].map(() => eq.n.post(`${url}/devolucao`, { valor: 150, comprovante: "Pix E1" }))); assert.equal(juntos.filter((x) => x.status === 200).length, 1);
  assert.equal((await loja.empresa.reload()).situacao, "encerrada"); assert.equal(await M.Movimento.sum("centavos"), 0);
});
test("empresa desativada pede para encerrar: fica esperando, e o CNPJ diz que a conta está suspensa", async () => {
  const loja = await comSenha(await novaEmpresa({ cnpj: "12ABC34501DE35", situacao: "desativada", motivo: "Em análise" })), eq = await novaEquipe();
  const r = await loja.n.post("/v1/empresa/encerramento", ENCERRAR); assert.equal(r.corpo.situacao, "pedido"); assert.equal(r.corpo.pendencias[0].id, "desativada");
  for (const x of [await navegador().post("/v1/acesso/cnpj", { cnpj: CNPJ }), (await contaNova({ tipo: "empresa" })).r]) assert.deepEqual([x.status, x.corpo.error], [409, "conta-suspensa"]);
  await terminarEncerramentos(); assert.equal((await loja.empresa.reload()).situacao, "desativada");
  await eq.n.post(`/v1/equipe/contas/empresa/${loja.empresa.id}/situacao`, { situacao: "ativa" }); await terminarEncerramentos(); assert.equal((await loja.empresa.reload()).situacao, "encerrada");
});
test("a equipe também encerra, e dá para desistir antes do fim", async () => {
  const loja = await comSenha(await novaEmpresa()), eq = await novaEquipe(), url = `/v1/equipe/empresas/${loja.empresa.id}/encerramento`;
  await M.sequelize.transaction((t) => lancar({ unidadeId: loja.unidades[0].id, tipo: "recarga", centavos: 100, texto: "Recarga", chave: "r" }, t));
  assert.equal((await eq.n.post(url, { motivo: "Pedido por telefone." })).corpo.situacao, "pedido"); assert.equal((await eq.n.get(url)).corpo.pendencias.length, 1);
  assert.equal((await loja.n.delete("/v1/empresa/encerramento")).corpo.situacao, "nenhum"); assert.equal((await loja.n.delete("/v1/empresa/encerramento")).status, 422);
});
