/** Papéis: quem assina, título, observação e rodapé vêm do painel. Papel antigo sai com os dados do dia em que nasceu. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fecharFaturas } from "../../../src/features/faturas/fechar-faturas.service.js";
import { acharPessoa, comMissao, fechar } from "../../../src/features/participacao/participacao.service.js";
import { papelPdf } from "../../../src/templates/pdf/_base.js";
import { planilha, Valor } from "../../../src/utils/planilha.js";
import { adiantar, agora } from "../../../src/utils/relogio.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { mesMais } from "../../../src/utils/calendario.js";
import { diaEm, instante, mesDe } from "../../../src/utils/tempo.js";
import { CNPJ, descer, limpar, modelos as M, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, SENHA, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const irPara = (dia) => adiantar(instante(dia, 720) - agora());
const paginas = (pdf) => pdf.toString("latin1").match(/\/Type \/Page\b(?!s)/g).length;
const comSenha = async () => { const e = await novaEquipe(); await e.conta.update({ senhaHash: await guardarSenha(SENHA) }); return e; };
/** Uma fatura fechada no dia 1 do mês que vem. */
async function cena() {
  const equipe = await comSenha(), loja = await novaEmpresa({ modo: "fatura", razao: "Mercado Um Ltda.", unidades: ["Centro"] }), quem = await novoAutonomo(), mes = mesMais(mesDe(diaEm(agora())), 1);
  irPara(`${mes}-10`);
  const m = await novaMissao({ empresa: loja.empresa, unidade: loja.unidades[0], emHoras: -30, horas: 4, pessoas: [[quem.conta, "presente"]] });
  await comMissao(m.id, (x, t) => fechar(x, acharPessoa(x, quem.conta.id), 240, { por: loja.conta.id, acao: "horas" }, t));
  irPara(`${mesMais(mes, 1)}-01`); await fecharFaturas();
  return { equipe: equipe.n, loja, f: await M.Fatura.findOne({ where: { empresaId: loja.empresa.id } }) };
}
const troca = async (n, chave, campos) => ok(await trocarConteudo(n, chave, (v) => ({ ...v, ...campos }), { senha: SENHA }));

test("fatura antiga guarda empresa, unidade, título, rodapé e nome da taxa do dia em que fechou", async () => {
  const { equipe, loja, f } = await cena(), rota = `/v1/empresa/faturas/${f.id}`, antes = ok(await loja.n.get(`${rota}/papel`));
  assert.deepEqual([antes.papel.emissor.razao, antes.papel.contato, antes.papel.nomeDaTaxa], ["", "", "Taxa do Ponto União"]);
  await troca(equipe, "empresa", { razao: "Ponto Novo Ltda.", cnpj: CNPJ, papel: "Outro rodapé.", nomeDaTaxa: "Taxa de serviço" });
  await troca(equipe, "contatos", { telefone: "1130000000" });
  await troca(equipe, "papeis", { fatura: { titulo: "Conta de {mes}", observacao: "Pague em dia." }, comprovante: { titulo: "Recibo", observacao: "" } });
  await loja.empresa.update({ razao: "Mercado Dois Ltda." }); await loja.unidades[0].update({ nome: "Praça Nova" });
  const depois = ok(await loja.n.get(`${rota}/papel`));
  assert.deepEqual([depois.papel, depois.empresa.razao, depois.empresa.unidades[0].nome], [antes.papel, "Mercado Um Ltda.", "Centro"]);
  assert.match((await loja.n.get("/v1/empresa/faturas.csv")).corpo.toString(), /"Centro"/);
  // O comprovante nasce no pagamento: sai com o que vale nesse dia.
  await f.update({ situacao: "paga", pagaEm: new Date(+agora() + 1000), metodo: "pix" });
  const { papel } = ok(await loja.n.get(`${rota}/recibo`));
  assert.deepEqual([papel.titulo, papel.emissor.razao, papel.rodape, papel.nomeDaTaxa], ["Recibo", "Ponto Novo Ltda.", "Outro rodapé.", "Taxa de serviço"]); assert.match(papel.contato, /\(11\) 3000-0000/);
  for (const r of [`${rota}.pdf`, `${rota}/recibo.pdf`]) assert.equal((await loja.n.get(r)).status, 200, r);
});
test("o nome da taxa trocado no painel chega às planilhas da empresa, e nunca ao papel do trabalhador", async () => {
  const { equipe, loja } = await cena(), a = await novoAutonomo();
  await troca(equipe, "empresa", { nomeDaTaxa: 'Serviço; "extra"' });
  for (const r of ["gastos.csv", "saldo.csv", "estornos.csv", "missoes.csv"]) assert.match((await loja.n.get(`/v1/empresa/${r}`)).corpo.toString().split("\r\n")[0], /"Serviço; ""extra"""/, r);
  const informe = await a.n.get(`/v1/autonomo/ganhos/informe?ano=${diaEm(agora()).slice(0, 4)}`);
  assert.match(ok(informe).papel.titulo, /^Informe de \d{4}$/); assert.doesNotMatch(JSON.stringify(informe.corpo), /nomeDaTaxa|Serviço/);
});
test("título sem {mes}, taxa escrita à mão e etiqueta são recusados", async () => {
  const { n } = await comSenha(), com = (id, campos) => trocarConteudo(n, "papeis", (v) => ({ ...v, [id]: { ...v[id], ...campos } }), { senha: SENHA });
  for (const [id, campos] of [["fatura", { titulo: "Fatura" }], ["fatura", { titulo: "" }], ["pix", { observacao: "A loja paga taxa de 10%." }], ["informe", { observacao: "<b>oi</b>" }], ["pix", { titulo: "Pix de {mes}" }]]) assert.equal((await com(id, campos)).status, 400, JSON.stringify(campos));
});
test("PDF: vazio, enorme e com letra estranha não quebra; planilha não vira fórmula", async () => {
  const fim = { titulo: "T".repeat(60), rodape: "r ".repeat(100), contato: "c ".repeat(140), observacao: "o ".repeat(150), emissor: { razao: "R".repeat(120), cnpj: CNPJ, endereco: "e ".repeat(100) } };
  assert.equal(paginas(await papelPdf({ titulo: "Zero", campos: [["CNPJ", ""]] })), 1);
  assert.ok(paginas(await papelPdf({ ...fim, campos: [["Empresa", "=1+1 😀 <b>"]], blocos: [{ titulo: "Missões", linhas: Array.from({ length: 300 }, () => ({ data: "01/12", texto: "Carga, 4 horas", valor: "R$ 99.999.999,99" })) }], total: ["Total", "R$ 99.999.999,99"] })) > 5);
  assert.equal(planilha(["=Taxa", "Valor"], [["=1+1", new Valor(-9999999999)]]), '\ufeff"\'=Taxa";Valor\r\n"\'=1+1";"-99999999,99"');
});
