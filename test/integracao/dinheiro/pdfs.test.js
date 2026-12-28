/** Cada documento em PDF: quem pode baixar, o que entra nele e o que nunca entra. Os modelos ficam em src/templates/pdf. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { acharPessoa, comMissao, fechar } from "../../../src/features/participacao/participacao.service.js";
import { EXEMPLOS_PDF } from "../../../scripts/pdfs-de-exemplo.js";
import { MODELOS_PDF, montarPdf } from "../../../src/templates/pdf/index.js";
import { diaEm } from "../../../src/utils/tempo.js";
import { agora } from "../../../src/utils/relogio.js";
import { descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ehPdf = (r, nome) => { assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.match(r.corpo.toString("latin1").slice(0, 5), /%PDF-/); if (nome) assert.match(r.cabecalhos.get("content-disposition"), nome); };
/** Tudo o que o documento escreve, em um texto só. */
const escrito = (modelo, dados) => JSON.stringify(MODELOS_PDF[modelo](dados)).replace(/\u00a0/g, " ");
const exemplo = (modelo, caso = "normal") => EXEMPLOS_PDF.find((x) => x.modelo === modelo && x.caso === caso).dados;
const centavos = (t) => Math.round(Number(t.replace(/[^\d,-]/g, "").replace(",", ".")) * 100);

test("todo modelo abre sem dados, com dados normais e com dados extremos", async () => {
  for (const { modelo, caso, dados } of EXEMPLOS_PDF) {
    const pdf = await montarPdf(modelo, dados); assert.match(pdf.toString("latin1").slice(0, 5), /%PDF-/, `${modelo} ${caso}`);
    assert.doesNotMatch(escrito(modelo, dados), /undefined|NaN|Invalid/, `${modelo} ${caso}`);
  }
  assert.deepEqual(new Set(EXEMPLOS_PDF.map((x) => x.modelo)), new Set(Object.keys(MODELOS_PDF)));
});
test("a conta fecha: as linhas somam o total, e o Pix a caminho fica de fora", () => {
  const f = MODELOS_PDF.fatura(exemplo("fatura")), linhas = f.blocos[0].linhas.reduce((t, l) => t + centavos(l.valor), 0);
  assert.equal(linhas, centavos(f.somas[0][1])); assert.equal(linhas + centavos(f.somas[1][1]), centavos(f.total[1]));
  const p = MODELOS_PDF.pix(exemplo("pix", "antecipado")); assert.equal(p.blocos[0].linhas.reduce((t, l) => t + centavos(l.valor), 0) - Math.abs(centavos(p.somas[1][1])), centavos(p.total[1]));
  const e = MODELOS_PDF.extrato(exemplo("extrato")), [caminho, ...meses] = e.blocos;
  assert.equal(caminho.titulo, "A caminho"); assert.equal(meses.flatMap((m) => m.linhas).reduce((t, l) => t + centavos(l.valor), 0), centavos(e.total[1]));
});
test("o PDF de quem trabalha nunca fala da taxa da empresa", () => {
  for (const modelo of ["pix", "extrato", "informe"]) for (const x of EXEMPLOS_PDF.filter((e) => e.modelo === modelo)) {
    assert.doesNotMatch(escrito(modelo, { ...x.dados, papel: { ...x.dados.papel, nomeDaTaxa: "SEGREDO" } }), /SEGREDO|10%/, modelo);
  }
});
test("autônomo: comprovante só do Pix que caiu, e só do próprio", async () => {
  const a = await novoAutonomo(), b = await novoAutonomo({ email: "bia@exemplo.com" }), hoje = diaEm(agora());
  const pix = (mais) => M.Repasse.create({ id: randomUUID(), contaId: a.conta.id, dia: hoje, tipo: "semanal", centavos: 8000, taxaCentavos: 0, chaveMascarada: "an•••@exemplo.com", idExterno: randomUUID(), ...mais });
  const pago = await pix({ situacao: "pago", pagoEm: agora() }), falta = await pix({ situacao: "enviando", tipo: "antecipado" });
  ehPdf(await a.n.get(`/v1/autonomo/ganhos/pix/${pago.id}.pdf`), /comprovante-pix-/);
  assert.equal((await a.n.get(`/v1/autonomo/ganhos/pix/${falta.id}.pdf`)).corpo.error, "nao-pago");
  assert.equal((await b.n.get(`/v1/autonomo/ganhos/pix/${pago.id}.pdf`)).status, 404);
  for (const r of ["extrato.pdf", `extrato.pdf?ano=${hoje.slice(0, 4)}&tipo=repasse`, "informe.pdf", "informe.pdf?ano=2021"]) { ehPdf(await a.n.get(`/v1/autonomo/ganhos/${r}`)); ehPdf(await b.n.get(`/v1/autonomo/ganhos/${r}`)); }
});
test("empresa: gastos do mês com e sem trabalho, só a unidade dela, e quem trabalha não abre", async () => {
  const loja = await novaEmpresa({ unidades: ["Centro", "Praça"] }), outra = await novaEmpresa({ email: "outra@exemplo.com" }), quem = await novoAutonomo();
  ehPdf(await loja.n.get("/v1/empresa/gastos.pdf"), /gastos-\d{4}-\d{2}\.pdf/);
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30, horas: 4, pessoas: [[quem.conta, "presente"]] });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, quem.conta.id), 240, { por: loja.conta.id, acao: "horas" }, t));
  const mes = String(m.dia).slice(0, 7);
  for (const f of ["", `&unidade=${loja.unidades[0].id}`, `&unidade=${loja.unidades[1].id}`]) ehPdf(await loja.n.get(`/v1/empresa/gastos.pdf?mes=${mes}${f}`));
  assert.equal((await loja.n.get("/v1/empresa/gastos.pdf?mes=2026-13")).status, 400);
  assert.notEqual((await quem.n.get("/v1/empresa/gastos.pdf")).status, 200); ehPdf(await outra.n.get("/v1/empresa/gastos.pdf"));
});
test("aceite: um PDF por texto, das duas áreas, e nunca o de outra pessoa", async () => {
  const a = await novoAutonomo(), b = await novoAutonomo({ email: "bia@exemplo.com" }), loja = await novaEmpresa();
  const aceito = async (n) => { let t = (await n.get("/v1/termos")).corpo; if (!t.aceites.length) t = (await n.post("/v1/termos/aceite", { versao: t.versao })).corpo; return t.aceites[0].id; };
  const [ida, idl] = [await aceito(a.n), await aceito(loja.n)];
  for (const t of ["termos", "privacidade", "conta-propria"]) ehPdf(await a.n.get(`/v1/termos/aceites/${ida}.pdf?texto=${t}`), new RegExp(`aceite-${t}-`));
  ehPdf(await loja.n.get(`/v1/termos/aceites/${idl}.pdf?texto=termos`)); assert.equal((await loja.n.get(`/v1/termos/aceites/${idl}.pdf?texto=conta-propria`)).status, 404);
  assert.equal((await b.n.get(`/v1/termos/aceites/${ida}.pdf?texto=termos`)).status, 404); assert.equal((await a.n.get(`/v1/termos/aceites/${ida}.pdf?texto=xis`)).status, 400);
});
