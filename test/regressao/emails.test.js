/** Erros que já aconteceram nos e-mails. Cada teste falha se o erro voltar: veja provas.js. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fecharFaturas } from "../../src/features/faturas/fechar-faturas.service.js";
import { enviados } from "../../src/providers/email/index.js";
import { montarEmail } from "../../src/utils/email-html.js";
import { adiantar, agora } from "../../src/utils/relogio.js";
import { contaNova, descer, limpar, modelos as M, novaEmpresa, novaMissao, novoAutonomo, subir } from "../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const DIA = 864e5;

async function mesFechado(campos, unidades) {
  const loja = await novaEmpresa({ unidades, ...campos }), a = await novoAutonomo();
  for (const [i, unidade] of loja.unidades.entries()) {
    const m = await novaMissao({ empresa: loja.empresa, unidade, emHoras: -30 - i * 10, taxaPct: 10 });
    await M.Participacao.create({ missaoId: m.id, contaId: a.conta.id, situacao: "finalizada", valorCentavos: 8000, horasOkEm: agora() });
  }
  adiantar(32 * DIA); enviados.length = 0;
  await fecharFaturas();
  return enviados.filter((e) => e.para === loja.empresa.emailFatura);
}

// 24/12/2026: a fatura fechava e o e-mail do mês nunca saía; só o log contava. Causa: faltava um dado do modelo, e montar o e-mail falhava calado.
test("quando a fatura do mês fecha, o e-mail chega com valor e vencimento", async () => {
  const chegaram = await mesFechado({ emailFatura: "financeiro@exemplo.com" }, ["Centro"]);
  assert.equal(chegaram.length, 1);
  assert.match(chegaram[0].texto, /R\$\s88,00/); assert.match(chegaram[0].texto, /28 de \p{L}+/u);
});
// 24/12/2026: o mesmo e-mail trazia as unidades em outra ordem a cada vez. Causa: a lista vinha na ordem em que o banco devolvia as missões.
test("o e-mail da fatura por unidade traz as unidades em ordem alfabética, com número na ordem certa", async () => {
  const [email] = await mesFechado({ separar: true, emailFatura: "financeiro@exemplo.com" }, ["Loja 10", "Água Rasa", "Vila Nova", "Loja 2", "Centro"]);
  const nomes = ["Água Rasa", "Centro", "Loja 2", "Loja 10", "Vila Nova"], onde = nomes.map((n) => email.texto.search(new RegExp(`${n}\\b`)));
  assert(onde.every((i) => i >= 0), "falta unidade no e-mail"); assert.deepEqual(onde, [...onde].sort((x, y) => x - y));
});
// 24/12/2026: o aviso de novo acesso às vezes vinha sem dia nem hora, e a pessoa não sabia se tinha sido ela.
test("o e-mail de novo acesso diz o dia e a hora", async () => {
  await contaNova();
  const aviso = enviados.filter((e) => e.para === "ana@exemplo.com" && !/código/.test(e.texto)).at(-1);
  assert(aviso, "o e-mail não saiu"); assert.match(aviso.texto, /\d{1,2} de \p{L}+, \d{2}h\d{2}/u);
});
// 24/12/2026: o valor saía "RR$ nbsp;486,00". Causa: em JavaScript, "R$&nbsp;" no lugar do texto de uma troca repete o trecho achado.
test("o valor no e-mail sai como R$ 486,00, sem letra a mais nem código aparecendo", () => {
  for (const valor of ["R$ 486,00", "R$\u00a0486,00", "R$ 1.234.567,89"]) {
    const { html, texto } = montarEmail("pix-enviado", { valor, data: "24 de dezembro", chave: "x" });
    const visto = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&[#\w]+;/g, "");
    assert(visto.includes(valor.replace("\u00a0", " ")), valor);
    for (const t of [visto, texto]) assert(!/RR\$|nbsp/.test(t), valor);
  }
});
