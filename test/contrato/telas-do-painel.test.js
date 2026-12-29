/**
 * O que cada página do admin lê e o que a API responde, campo a campo. O lado da tela são os exemplos do próprio site: campo novo lá falha aqui até a API responder.
 * DE: o campo da tela que tem outro nome ou sai de uma conta na API. É a lista do que services/admin precisa trocar ao ligar cada página.
 */
import "../apoio/modo-manual.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { FILAS } from "../../src/features/equipe-painel/filas.constants.js";
import { agora } from "../../src/utils/relogio.js";
import { doFront } from "../apoio/front.js";
import { descer, limpar, modelos as M, novaEquipe, subir } from "../apoio/index.js";
import { umEmCada } from "../apoio/um-em-cada-fila.js";

const [pix, dinheiro, cadastros, missoes, atendimento, inicio] = await Promise.all(["pix", "dinheiro", "cadastros", "missoes", "atendimento", "home"].map((f) => doFront(`services/admin/${f}.js`)));
const { MENU, menuCounts, hrefOf } = await doFront("lib/admin/menu.js"), { QUEUES, waiting, toPay, incoming } = await doFront("lib/admin/queues.js");
before(subir); after(descer); beforeEach(limpar);
const E = "/v1/equipe", D = "dinheiro";
const tipo = (v) => (Array.isArray(v) ? "lista" : v === null || v === undefined ? "" : typeof v);
/** Todos os campos que algum item da lista traz. */
const juntar = (lista) => { const o = {}; for (const x of lista) for (const [k, v] of Object.entries(x)) if (tipo(v) || !(k in o)) o[k] = v; return o; };
const em = (o, caminho) => caminho.split(".").reduce((x, k) => x?.[k], o);
/** "": não vem da API, de propósito; o porquê está ao lado de cada uma, em DE. */
function faltas(tela, api, de = {}) {
  return Object.entries(tela).flatMap(([k, v]) => {
    const troca = de[k]; if (troca === "") return [];
    const x = em(api, troca ?? k); if (x === undefined) return [`falta ${k}${troca ? ` (${troca})` : ""}`];
    return !troca && tipo(v) && tipo(x) && tipo(v) !== tipo(x) ? [`${k}: a tela lê ${tipo(v)}, a API manda ${tipo(x)}`] : [];
  });
}
const SO_DO_EXEMPLO = { empresa: "", feito: "", desde: "enviadoEm", conta: "id" };
const tirar = (n, ...rotas) => Promise.all(rotas.map(async (r) => { const { status, corpo } = await n.get(`${E}/${r}`); assert.equal(status, 200, r); return corpo; }));

test("dinheiro: Pix, recargas, saldos, faturas, retidos, contestados e ganho têm na API tudo o que a tela lê", async () => {
  const eq = await novaEquipe(), { l } = await umEmCada(eq), n = eq.n;
  await M.Movimento.create({ unidadeId: l.unidades[0].id, tipo: "recarga", centavos: 5000, texto: "Pix", chave: `x:${randomUUID()}`, em: agora() });
  const [p, r, s, b, f, t, c, g] = await tirar(n, `${D}/repasses?fila=paraFazer`, `${D}/recargas?fase=conferencia`, `${D}/saldos`, `${D}/saldos-baixos`, `${D}/faturas`, `${D}/retidos`, `${D}/contestacoes?tipo=todos`, `${D}/ganho`);
  const [um] = await tirar(n, `${D}/repasses/${p.itens[0].id}`), [mov] = await tirar(n, `${D}/empresas/${l.empresa.id}/movimentos`);
  // foi, era e ago: só da demonstração. items: vem ao abrir.
  assert.deepEqual(faltas(juntar(pix.pixNow()), juntar(p.itens), { foi: "", era: "", ago: "", items: "" }), []); assert.ok(Array.isArray(um.items));
  assert.deepEqual(faltas(juntar(dinheiro.recargasNow()), r.itens[0], { nome: "empresa.nome", total: "valor", desde: "informadaEm" }), []);
  assert.deepEqual(faltas(juntar(dinheiro.saldosNow()), s.itens[0], { id: "unidade.id", nome: "unidade.nome", fase: "recarga" }), []);
  assert.deepEqual(faltas(juntar(dinheiro.lowNow().itens), b.itens[0]), []); assert.deepEqual(faltas(dinheiro.lowNow(), b), []);
  assert.deepEqual(faltas(juntar(dinheiro.movesOfCompany("e1").itens), mov.itens[0]), []);
  // left: na API são os dias até vencer; o que falta pagar é `falta`. back: só da demonstração.
  assert.deepEqual(faltas(juntar(dinheiro.faturasNow()), f.itens[0], { nome: "empresa.nome", left: "falta", back: "" }), []);
  assert.deepEqual(faltas(juntar(dinheiro.retidosNow()), t.itens[0], { empresa: "", feito: "" }), []); assert.deepEqual(faltas(dinheiro.retidosNow()[0].item, t.itens[0].item), []);
  assert.deepEqual(faltas(juntar(dinheiro.contestacoesNow()), c.itens[0], { empresa: "", feito: "", nome: "de", unit: "unidade.id" }), []);
  assert.deepEqual([t.itens[0].item.name, c.itens[0].name], ["Operador de caixa", "Operador de caixa"], "a tela escreve a função por extenso, e role é o código");
  assert.deepEqual(faltas(inicio.homeOf("comum").ganho, g), []);
});
test("dia a dia: cadastros, documentos, verificação, casos, faltas, pedidos, notas e camisetas têm na API tudo o que a tela lê", async () => {
  const { n, ...eq } = await novaEquipe(); await umEmCada({ n, ...eq });
  const [a, r, d, k, v, g, h, x, j, z, p, o, c] = await tirar(n, "cadastros?situacao=analise", "cadastros?situacao=revisao", "documentos", "carteiras", "alertas", "vinculos", "missoes/horas", "missoes/negadas", "missoes/suspensoes", "missoes/faltas", "pedidos", "avaliacoes", "camisetas"), t = cadastros.cadastrosNow();
  for (const [tela, api] of [[t.cadastros, a], [t.revisoes, r]]) assert.deepEqual(faltas(juntar(tela), api.itens[0], { ...SO_DO_EXEMPLO, area: "tipo" }), []);
  assert.deepEqual(faltas(juntar(t.documentos), d.itens[0], { ...SO_DO_EXEMPLO, conta: "conta", nome: "de.nome", area: "de.area", quem: "de.nome", anterior: "anteriores", tipo: "" }), []); // tipo: separa documento de carteira, que são duas rotas
  assert.deepEqual(faltas(juntar(t.carteiras), k.itens[0], { empresa: "", feito: "", tipo: "", conta: "conta", desde: "enviadaEm", doc: "", name: "", area: "" }), []); // carteira de trabalho é sempre de autônomo e tem um nome só
  assert.deepEqual(faltas(juntar(t.alertas), v.itens[0], { feito: "situacao", desde: "abertoEm" }), []);
  assert.deepEqual(faltas(juntar(t.vinculos), g.itens[0], { gestor: "id", feito: "vinculo" }), []);
  const casos = Object.values(missoes.casosNow()).flat(), DO_CASO = { nome: "person.name", conta: "person.id", empresa: "", tipo: "", feito: "" };
  for (const [nome, api] of [["horas", h], ["entrada", x]]) { const l = casos.filter((i) => i.tipo === nome); assert.deepEqual(faltas(juntar(l), api.itens[0], { ...DO_CASO, vez: nome === "entrada" ? "faltasRecentes" : "" }), [], nome); assert.deepEqual(faltas(l[0].mission, api.itens[0].mission), [], nome); }
  for (const campo of ["vez", "suspensao", "foto", "caso", "mission", "place", "unit"]) assert.ok(campo in j.itens[0], campo);
  const [um] = await tirar(n, `missoes/faltas/${z.itens[0].id}`);
  assert.deepEqual(faltas(juntar(missoes.faltasNow()), { ...z.itens[0], ...um }, { ...DO_CASO, desde: "marcadaEm", valor: "valorDoLugar" }), []); assert.ok(z.itens[0].marcadaEm && um.marcadaEm, "falta antiga, sem a hora guardada: vale o fim da missão");
  // anexos vêm na conversa de quem mandou. prazo, quando e role: só em dados pessoais e em acidente.
  assert.deepEqual(faltas(juntar(atendimento.requestsNow()), p.itens[0], { nome: "de.nome", conta: "de.id", empresa: "", tipoDaCaixa: "grupo", fila: "grupo", desde: "esperaDesde", data: "chegou", mudouEm: "atualizadoEm", situacaoDaConta: "de.situacao", anexos: "", prazo: "", quando: "", role: "", feito: "" }), []);
  assert.deepEqual(faltas(juntar(atendimento.notesNow()), o.itens[0], { nome: "pessoa", desde: "em", feito: "situacao" }), []);
  assert.deepEqual(faltas(juntar(atendimento.shirtsNow()), c.itens[0], { nome: "de.nome", conta: "de.id", empresa: "", desde: "pedidaEm", feito: "", motivo: "", endereco: "", total: "" }), []); // motivo só na recusada; endereço só em casa; total só na paga
});
test("missões: a lista e a ficha trazem gente, lugares, taxa, quem falta chegar e quando foi publicada", async () => {
  const { n, ...eq } = await novaEquipe(); await umEmCada({ n, ...eq });
  const [m] = await tirar(n, "missoes?quando=passadas&resumo=true"), [um] = await tirar(n, `missoes/${m.itens[0].id}`);
  assert.deepEqual(faltas(juntar(missoes.missoesNow()), { ...m.itens[0], cancelamento: um.cancelamento }, { seed: "" }), []);
  for (const campo of ["people", "publicadaEm", "ultimaReservaEm", "notaContestada", "casos", "cancelamento"]) assert.ok(campo in um, campo);
});

/** Onde cada fila é listada, com o mesmo filtro que a página usa. */
const LISTA = {
  cadastros: "cadastros?situacao=analise", revisoes: "cadastros?situacao=revisao", documentos: "documentos", carteiras: "carteiras", alertas: "alertas", vinculos: "vinculos", horas: "missoes/horas", negadas: "missoes/negadas", suspensoes: "missoes/suspensoes",
  contestacoes: "dinheiro/contestacoes?tipo=todos", retidos: "dinheiro/retidos", avaliacoes: "avaliacoes", suporte: "pedidos?grupo=suporte", lgpd: "pedidos?grupo=lgpd", seguro: "pedidos?grupo=seguro", contas: "pedidos?grupo=conta", recargas: "dinheiro/recargas?fase=conferencia",
  pixDaSemana: "dinheiro/repasses?fila=pixDaSemana", antecipacoes: "dinheiro/repasses?fila=antecipacoes", pixParados: "dinheiro/repasses?fila=pixParados", pixComFalha: "dinheiro/repasses?fila=pixComFalha", pixComAlerta: "dinheiro/repasses?fila=pixComAlerta", faturasVencidas: "dinheiro/faturas",
};
/** Páginas da outra metade do admin, conferidas lá. */
const DA_OUTRA_METADE = ["turmas", "encerramentos", "comunidade", "camisetas", "dicas"];
test("os números batem: Início, menu, agenda e cada página contam o mesmo, com os dados da API", async () => {
  const { n, ...eq } = await novaEquipe();
  const confere = async (cheio) => {
    const [painel, { filas }, agenda] = await tirar(n, "painel", "filas", "agenda"), total = waiting(filas);
    assert.deepEqual(painel.filas, filas); assert.equal(agenda.quantos, total, "O que fazer"); assert.equal(Object.values(menuCounts(filas)).reduce((t, x) => t + x, 0), total, "menu");
    assert.deepEqual(QUEUES.map((q) => q.id).toSorted(), Object.keys(FILAS).toSorted(), "as mesmas filas nos dois lados"); assert.deepEqual(QUEUES.filter((q) => !hrefOf(q)), [], "toda fila abre uma página"); assert.ok(MENU.length);
    for (const [fila, rota] of Object.entries(LISTA)) { const [lista] = await tirar(n, rota); assert.equal(lista.total, filas[fila].quantos, fila); if (cheio && fila !== "pixComAlerta") assert.ok(lista.total > 0, fila); if (filas[fila].total !== undefined) assert.equal(lista.soma?.pedido ?? lista.soma, filas[fila].total, `soma de ${fila}`); }
    const [fazer, falhas, recargas, faturas] = await tirar(n, "dinheiro/repasses?fila=paraFazer", "dinheiro/repasses?fila=pixComFalha", "dinheiro/recargas?fase=conferencia", "dinheiro/faturas");
    assert.equal(toPay(filas), fazer.soma + falhas.soma, "Pix para fazer, no Início"); assert.equal(incoming(filas).reduce((t, q) => t + q.total, 0), recargas.soma.pedido + faturas.faltam, "Para entrar das empresas");
    const [camisetas] = await tirar(n, "camisetas"); assert.equal(["analise", "pagamento", "pedida", "separada"].reduce((n, e) => n + camisetas.estados[e], 0), filas.camisetas.quantos);
    return filas;
  };
  await confere(false); await umEmCada({ n, ...eq }); const filas = await confere(true);
  assert.deepEqual(Object.keys(filas).filter((f) => !LISTA[f]).toSorted(), DA_OUTRA_METADE.toSorted());
});
