/** Relatórios das três áreas: cada um só com o que é da pessoa, e a tela, o PDF e a planilha com os mesmos números. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { RELATORIOS, periodoDe } from "../../src/features/relatorios/relatorios.service.js";
import { acharPessoa, comMissao, fechar } from "../../src/features/participacao/participacao.service.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm } from "../../src/utils/tempo.js";
import { descer, limpar, modelos as M, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, novoGestor, somarDias, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const TUDO = "periodo=tudo", soma = (r, nome) => r.somas.find((s) => s.nome === nome)?.valor;
const linhasDe = (r) => ok(r).toString().split("\r\n");
/** Duas lojas; na primeira, uma missão feita e uma falta no Centro, e uma missão feita na Vila. */
async function cena() {
  const loja = await novaEmpresa({ unidades: ["Centro", "Vila"] }), outra = await novaEmpresa({ unidades: ["Longe"] }), ana = await novoAutonomo({ nome: "Ana Prado" }), bia = await novoAutonomo({ nome: "Bia Reis" });
  const trabalhar = async (l, u, quem, funcao, mais = []) => {
    const m = await novaMissao({ empresa: l.empresa, unidade: l.unidades[u], emHoras: -30, horas: 4, funcao, pessoas: [[quem.conta, "presente"], ...mais] });
    await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, quem.conta.id), 240, { por: l.conta.id, acao: "horas" }, t));
    return m;
  };
  await trabalhar(loja, 0, ana, "caixa", [[bia.conta, "falta"]]); await trabalhar(loja, 1, bia, "limpeza"); await trabalhar(outra, 0, ana, "caixa");
  return { loja, outra, ana, bia, equipe: await novaEquipe() };
}

test("todo relatório abre na tela, no PDF e na planilha, com e sem dados, e com cada filtro que ele diz ter", async () => {
  const vazios = { autonomo: (await novoAutonomo()).n, empresa: (await novaEmpresa()).n, equipe: (await novaEquipe()).n };
  const provar = async (n, area, id) => {
    const url = `/v1/${area}/relatorios/${id}`, r = ok(await n.get(`${url}?${TUDO}`));
    assert.equal(r.nome, RELATORIOS[area][id].nome); assert.ok(r.somas.length); assert.ok(r.somas.every((s) => !/NaN|undefined|null/.test(s.nome + s.valor)), JSON.stringify(r.somas));
    assert.ok(!/NaN|undefined|null|Invalid/.test(JSON.stringify(r.itens.map(({ selo, ...i }) => i))), `${area}/${id}: ${JSON.stringify(r.itens)}`);
    assert.equal(ok(await n.get(`${url}.pdf?${TUDO}`)).subarray(0, 5).toString(), "%PDF-");
    assert.equal(linhasDe(await n.get(`${url}.csv?${TUDO}`)).length, r.total + 1, `${area}/${id}`);
    for (const s of r.situacoes) assert.ok(ok(await n.get(`${url}?${TUDO}&situacao=${s.id}`)).total <= r.total);
    if (RELATORIOS[area][id].filtros.includes("funcao")) ok(await n.get(`${url}?${TUDO}&funcao=caixa`));
    if (RELATORIOS[area][id].filtros.includes("busca")) assert.equal(ok(await n.get(`${url}?${TUDO}&busca=nadaigual%25`)).total, 0);
  };
  assert.equal(soma(ok(await vazios.autonomo.get(`/v1/autonomo/relatorios/avaliacoes?${TUDO}`)), "Nota média"), "Nenhuma");
  for (const [area, n] of Object.entries(vazios)) for (const id of Object.keys(RELATORIOS[area])) await provar(n, area, id);
  const c = await cena();
  for (const [area, n] of [["autonomo", c.ana.n], ["empresa", c.loja.n], ["equipe", c.equipe.n]]) for (const id of Object.keys(RELATORIOS[area])) await provar(n, area, id);
});

test("a soma da tela é a soma das linhas da planilha, e a taxa aparece aberta para a empresa", async () => {
  const { loja, ana, equipe } = await cena(), r = ok(await loja.n.get(`/v1/empresa/relatorios/gastos?${TUDO}`));
  const csv = linhasDe(await loja.n.get(`/v1/empresa/relatorios/gastos.csv?${TUDO}`)).slice(1).map((l) => l.split(";").map((v) => v.replaceAll('"', "")));
  const total = (i) => csv.reduce((t, l) => t + Number(l[i].replace(",", ".")), 0).toFixed(2).replace(".", ",");
  assert.deepEqual([soma(r, "Total"), soma(r, "Pessoas"), r.total], [`R$ ${total(7)}`, `R$ ${total(5)}`, 2]);
  const m = await M.Missao.findOne({ where: { empresaId: loja.empresa.id } }), taxa = Number(m.taxaPct);
  assert.equal(soma(r, "Pessoas"), "R$ 160,00"); assert.equal(total(7), (160 * (1 + taxa / 100)).toFixed(2).replace(".", ","));
  assert.equal(soma(ok(await ana.n.get(`/v1/autonomo/relatorios/ganhos?${TUDO}`)), "Valor das missões"), "R$ 160,00");
  // O ganho por empresa é o mesmo número da página Ganho.
  const hoje = diaEm(agora()), caixa = ok(await equipe.n.get(`/v1/equipe/dinheiro/ganho?de=${somarDias(hoje, -60)}&ate=${hoje}`));
  assert.equal(soma(ok(await equipe.n.get(`/v1/equipe/relatorios/ganho?${TUDO}`)), "Ganho do Ponto União"), `R$ ${caixa.total.toFixed(2).replace(".", ",")}`);
});

test("cada pessoa só vê o que é dela, e quem cuida de uma unidade só vê a dela", async () => {
  const { loja, outra, ana, bia } = await cena();
  for (const id of Object.keys(RELATORIOS.autonomo)) assert.doesNotMatch(JSON.stringify(ok(await bia.n.get(`/v1/autonomo/relatorios/${id}?${TUDO}`))), /Ana Prado/);
  assert.equal(ok(await bia.n.get(`/v1/autonomo/relatorios/ganhos?${TUDO}`)).total, 1);
  assert.equal(ok(await loja.n.get(`/v1/empresa/relatorios/missoes?${TUDO}`)).total, 2);
  assert.equal(ok(await outra.n.get(`/v1/empresa/relatorios/missoes?${TUDO}`)).total, 1);
  assert.equal(ok(await loja.n.get(`/v1/empresa/relatorios/missoes?${TUDO}&unidade=${outra.unidades[0].id}`)).total, 0);
  const daVila = (await novoGestor(loja.empresa, "gerente", loja.unidades[1].id)).n;
  for (const id of ["missoes", "presenca", "pessoas"]) assert.equal(ok(await daVila.get(`/v1/empresa/relatorios/${id}?${TUDO}`)).total, 1, id);
  assert.doesNotMatch(ok(await daVila.get(`/v1/empresa/relatorios/presenca.csv?${TUDO}`)).toString(), /Ana Prado|Centro/);
  assert.equal((await daVila.get(`/v1/empresa/relatorios/missoes?${TUDO}&unidade=${loja.unidades[0].id}`)).status, 404);
  // Dinheiro é de quem cuida dele: o gerente não abre, em nenhum formato.
  for (const [id, r] of Object.entries(RELATORIOS.empresa)) if (r.precisa) for (const fim of ["", ".pdf", ".csv"]) assert.equal((await daVila.get(`/v1/empresa/relatorios/${id}${fim}?${TUDO}`)).status, 403, id + fim);
  const dinheiroDaVila = (await novoGestor(loja.empresa, "financeiro", loja.unidades[1].id)).n;
  assert.equal(ok(await dinheiroDaVila.get(`/v1/empresa/relatorios/gastos?${TUDO}`)).total, 1);
  assert.equal((await navegador().get("/v1/equipe/relatorios/ganho")).status, 401); assert.equal((await ana.n.get("/v1/equipe/relatorios/ganho")).status, 401);
});

test("quem trabalha nunca vê a taxa da empresa, e a loja nunca vê quem desistiu", async () => {
  const { loja, ana } = await cena(), nome = ok(await loja.n.get(`/v1/empresa/relatorios/gastos?${TUDO}`)).somas[2].nome;
  for (const id of Object.keys(RELATORIOS.autonomo)) for (const fim of ["", ".csv"]) {
    const corpo = ok(await ana.n.get(`/v1/autonomo/relatorios/${id}${fim}?${TUDO}`)), t = fim ? corpo.toString() : JSON.stringify(corpo);
    assert.ok(!t.includes(nome) && !/taxa da empresa|88,00|176,00/i.test(t), `${id}${fim}`);
  }
  await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], pessoas: [[ana.conta, "saiu"]] });
  const r = ok(await loja.n.get(`/v1/empresa/relatorios/presenca?${TUDO}`));
  assert.equal(r.total, 3); assert.ok(!r.situacoes.some((s) => /cancel|perdeu/i.test(s.nome)));
  assert.equal(soma(ok(await ana.n.get(`/v1/autonomo/relatorios/presenca?${TUDO}`)), "Cancelou"), "1");
});

test("filtro que não existe ou data errada é recusado, e a página seguinte continua a lista", async () => {
  const { loja, equipe } = await cena(), n = loja.n, U = "/v1/empresa/relatorios";
  for (const q of ["/missoes?busca=x", "/gastos?funcao=nada", "/gastos?situacao=nada", "/gastos?periodo=datas&de=2026-01-01", "/gastos?periodo=datas&de=2026-02-01&ate=2026-01-01", "/gastos?periodo=sempre", "/gastos?periodo=datas&de=ontem&ate=hoje"]) assert.equal((await n.get(U + q)).status, 400, q);
  for (const q of ["/nada", "/constructor"]) assert.equal((await n.get(U + q)).status, 404, q);
  const um = ok(await n.get(`${U}/presenca?${TUDO}&limite=1`)), dois = ok(await n.get(`${U}/presenca?${TUDO}&limite=1&cursor=${um.proximo}`));
  assert.deepEqual([um.total, um.itens.length, dois.itens.length], [3, 1, 1]); assert.notEqual(um.itens[0].id, dois.itens[0].id); assert.deepEqual(um.somas, dois.somas);
  assert.equal(ok(await n.get(`${U}/pessoas?${TUDO}&funcao=limpeza`)).total, 1);
  assert.equal(ok(await n.get(`${U}/pessoas?${TUDO}&busca=ana%20prad`)).total, 1);
  // Baixar fica no Registro da equipe, com o filtro usado.
  ok(await equipe.n.get(`/v1/equipe/relatorios/pix.csv?${TUDO}&situacao=pago`)); ok(await equipe.n.get("/v1/equipe/relatorios/pix"));
  const visto = (await M.Auditoria.findAll({ where: { acao: "relatorio.baixar" } })).map((a) => [a.alvo, a.detalhe.formato, a.detalhe.situacao]);
  assert.deepEqual(visto, [["pix", "planilha", "pago"]]);
});

test("os períodos viram as datas certas, na virada do ano e em mês curto", () => {
  const p = (periodo, hoje) => Object.values(periodoDe({ periodo }, hoje)).join(" ");
  assert.equal(p("mes", "2028-02-10"), "2028-02-01 2028-02-29"); assert.equal(p("passado", "2027-01-05"), "2026-12-01 2026-12-31");
  assert.equal(p("tres", "2027-01-05"), "2026-11-01 2027-01-31"); assert.equal(p("semana", "2027-01-03"), "2026-12-28 2027-01-03"); assert.equal(p("ano", "2026-12-28"), "2026-01-01 2026-12-31");
});
