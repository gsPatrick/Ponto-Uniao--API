/** As regras em português continuam certas com qualquer valor que a equipe escolher. */
import assert from "node:assert/strict";
import { test } from "node:test";
import autonomo from "../../src/config/regras-texto/autonomo.js";
import empresa from "../../src/config/regras-texto/empresa.js";
import { frases, preencher, versaoLegal } from "../../src/config/regras-texto/frases.js";
import { mudancasDe, mudancasLegais } from "../../src/config/regras-texto/mudancas.js";
import contaPropria from "../../src/config/regras-texto/textos/conta-propria.js";
import duvidas from "../../src/config/regras-texto/textos/duvidas.js";
import { MUDANCAS } from "../../src/config/regras-texto/textos/meta.js";
import privacidade from "../../src/config/regras-texto/textos/privacidade.js";
import termos from "../../src/config/regras-texto/textos/termos.js";
import { sujeira } from "../apoio/texto-limpo.js";

const INICIAL = { BOOK_AHEAD: 5, ROW_MAX: 3, ROW_REST: 1, ROW_SCOPE: "unidade", CONFIRM_FROM: 12, CONFIRM_UNTIL: 2, PAUSE_UNCONFIRMED: 24, CANCEL_UNTIL: 2, CHECKIN_FROM: 0.5, CHECKOUT_UNTIL: 0.5, NEAR_KM: 30, TOLERANCE: 10 / 60, EXTRA_MAX: 2, PAUSE_DAYS: [1, 3, 7], ABSENCE_WINDOW: 30, PAYOUT_DAY: 5, ADVANCE_FEE: 2, ADVANCE_DAYS: 1, ADVANCE_UNTIL: 22, PROOF_DAYS: 3, FIRST_SCORE: 70, SEALS: [], SCORE: [["Nota", 40]], BILLING: false, TOPUP_MIN: 50, TOPUP_DAYS: 3, HOURS_MIN: 1, HOURS_MAX: 8, SEATS_MAX: 20, MONTHS_AHEAD: 3, INVITE_DAYS: 7, UNDO_ABSENCE: 48 };
const ZERADA = { ...INICIAL, BOOK_AHEAD: 1, ROW_MAX: 0, PAUSE_UNCONFIRMED: 0, CONFIRM_FROM: 24, CONFIRM_UNTIL: 1, CANCEL_UNTIL: 0, CHECKIN_FROM: 0, TOLERANCE: 0, PAUSE_DAYS: [2], ABSENCE_WINDOW: 1, PAYOUT_DAY: 6, ADVANCE_FEE: 0, ADVANCE_DAYS: 0, FIRST_SCORE: 1, SEATS_MAX: 1, MONTHS_AHEAD: 1, INVITE_DAYS: 1, UNDO_ABSENCE: 0, TOPUP_DAYS: 1, EXTRA_MAX: 1.5 };
const REDE = { ...INICIAL, ROW_SCOPE: "empresa", ROW_MAX: 1, ROW_REST: 2, PAYOUT_DAY: 0, BILLING: true, ADVANCE_FEE: 1.85, ADVANCE_DAYS: 3 };
const daEmpresa = (r, taxa = 10) => ({ ...r, COMPANY_FEE: taxa, ROLES: [], FEE_EXAMPLE: [80, 80 * taxa / 100, 80 + 80 * taxa / 100] });
const soTextos = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(soTextos) : []);
const doAutonomo = (r) => [autonomo(r), preencher([contaPropria, duvidas.trabalhar, MUDANCAS.autonomo], frases(r))];
const tudo = (r) => [...doAutonomo(r), empresa(daEmpresa(r)), empresa(daEmpresa(r, 0)), preencher([duvidas.empresa, MUDANCAS.empresa], frases(daEmpresa(r))), preencher([termos, privacidade], frases(r))];
const junto = (v) => soTextos(v).join("\n");

for (const [nome, r] of Object.entries({ "valores iniciais": INICIAL, "limites desligados e zeros": ZERADA, "limite pela empresa inteira": REDE }))
  test(`${nome}: nenhuma frase sai com buraco, chave por preencher ou valor vazio`, () => {
    for (const t of soTextos(tudo(r))) { assert.doesNotMatch(t, /\{[a-z_]+\}/, t); assert.deepEqual(sujeira(t.replace(/\[\[.*?\]\]/g, "x")).filter((s) => !/data ou palavra/.test(s)), [], t); }
  });
test("o autônomo nunca lê a taxa da empresa, nem nas mudanças", () => {
  for (const r of [INICIAL, ZERADA, REDE]) assert.doesNotMatch(junto(doAutonomo({ ...r, COMPANY_FEE: 13 })), /13\s?%|10\s?%|por cima|taxa do Ponto|empresa paga uma taxa/i);
  assert.equal(frases(INICIAL).taxa, undefined);
  const versoes = [{ versao: 3, em: "2027-01-02", mudou: [{ regra: "COMPANY_FEE", antes: 10, depois: 13 }] }, { versao: 2, em: "2027-01-01", mudou: [{ regra: "COMPANY_FEE", antes: 9, depois: 10 }, { regra: "CONFIRM_FROM", antes: 12, depois: 10 }] }];
  assert.deepEqual(mudancasDe("autonomo", versoes).map((v) => [v.versao, v.itens.map((i) => i.regra)]), [[2, ["CONFIRM_FROM"]]]);
  assert.deepEqual(mudancasDe("empresa", versoes)[0].itens, [{ regra: "COMPANY_FEE", nome: "Taxa do Ponto União", antes: "10%", depois: "13%" }]);
  assert.doesNotMatch(junto(mudancasLegais("autonomo", versoes)), /taxa/i);
});
test("a validade do convite aparece só para a empresa", () => {
  assert.match(junto(empresa(daEmpresa(INICIAL))), /Vale por 7 dias/); assert.match(junto(empresa(daEmpresa(ZERADA))), /Vale por 1 dia\./); assert.doesNotMatch(junto(autonomo(INICIAL)), /[Cc]onvite/);
  const v = [{ versao: 2, em: "", mudou: [{ regra: "INVITE_DAYS", antes: 7, depois: 10 }] }]; assert.deepEqual([mudancasDe("autonomo", v).length, mudancasDe("empresa", v)[0].itens[0].depois], [0, "10 dias"]);
});
test("desfazer a falta: a empresa lê o prazo da regra, e o autônomo lê o caminho, sem o prazo", () => {
  const ler = (r) => junto(empresa(daEmpresa(r)));
  assert.match(ler(INICIAL), /em até 48 horas\. Depois, só pelo suporte/); assert.match(ler({ ...INICIAL, UNDO_ABSENCE: 6 }), /em até 6 horas\. Depois/);
  for (const r of [ZERADA, { ...INICIAL, UNDO_ABSENCE: undefined }]) { assert.match(ler(r), /Peça ao suporte para desfazer/); assert.doesNotMatch(ler(r), /undefined|em até \d+ horas?\. Depois/); }
  // A API não manda este prazo ao autônomo: o texto dele não pode depender dele.
  const dele = ({ UNDO_ABSENCE, ...r }) => autonomo(r); assert.deepEqual(dele(INICIAL), autonomo({ ...INICIAL, UNDO_ABSENCE: 48 }));
  assert.match(junto(dele(INICIAL)), /A loja pode desfazer a falta\. Avise a loja ou o suporte logo/); assert.doesNotMatch(junto(dele(INICIAL)), /48|undefined|\{/);
  const v = [{ versao: 2, em: "", mudou: [{ regra: "UNDO_ABSENCE", antes: 48, depois: 24 }] }]; assert.deepEqual([mudancasDe("autonomo", v).length, mudancasDe("empresa", v).length], [0, 1]);
});
test("documento recusado: o texto da pessoa diz o caminho e não acusa ninguém", () => {
  const t = junto(autonomo(INICIAL)); assert.match(t, /anterior volta a valer\. Nos outros casos, ele não volta: fale com o suporte/); assert.match(t, /Com a conta desativada, só o suporte troca a chave/);
  assert.match(t, /Você não faz reserva nova até a equipe terminar\. O saldo, o extrato e o próximo Pix continuam\. As missões já reservadas também, a não ser que você receba um aviso de cancelamento/);
  for (const x of [doAutonomo(INICIAL), daEmpresa(INICIAL)]) assert.doesNotMatch(junto(x), /fraud|adulter|falsific/i);
  // Regra só da equipe: a troca não aparece no histórico de ninguém, com o nome da API ou outro.
  const v = [{ versao: 2, em: "", mudou: [{ regra: "FRAUDE_BLOQUEIA_CONTA", antes: 1, depois: 0 }] }];
  for (const publico of ["autonomo", "empresa"]) { assert.deepEqual(mudancasDe(publico, v), []); assert.deepEqual(mudancasLegais(publico, v), []); }
});
test("hora extra com conflito: a loja lê só que a pessoa não tem disponibilidade", () => {
  const h = junto(empresa(daEmpresa(INICIAL)).find((t) => t.id === "hora-extra")); assert.match(h, /não tem disponibilidade/); assert.doesNotMatch(h, /outra (missão|loja|empresa|unidade)|compromisso|conflito/i);
  assert.match(junto(autonomo(INICIAL)), /a loja não fica sabendo o motivo/);
});
test("os termos dizem que a empresa paga uma taxa, sem dizer quanto", () => {
  const t = junto(preencher(termos, frases(INICIAL))); assert.match(t, /cobra da empresa uma taxa/); assert.doesNotMatch(t, /10\s?%/);
});
test("limite de missões seguidas: some desligado, e diz unidade ou empresa conforme o escopo", () => {
  assert.ok(!autonomo(ZERADA).some((t) => t.id === "seguidas") && !empresa(daEmpresa(ZERADA)).some((t) => t.id === "seguidas"));
  assert.doesNotMatch(junto(tudo(ZERADA)), /seguidas/);
  assert.match(junto(autonomo(INICIAL)), /na mesma loja/); assert.match(junto(autonomo(REDE)), /na mesma empresa/); assert.match(frases(REDE).seguidas, /somando todas as unidades/);
});
test("o dia do repasse e a taxa de antecipar seguem o que a equipe escolheu", () => {
  assert.match(junto(autonomo(ZERADA)), /todo sábado/); assert.match(junto(autonomo(ZERADA)), /sem taxa/); assert.match(junto(autonomo(REDE)), /todo domingo/); assert.match(junto(autonomo(REDE)), /1,85%/); assert.match(junto(autonomo(INICIAL)), /toda sexta/);
  assert.doesNotMatch(junto(tudo(ZERADA)), /sexta/);
});
test("os termos sobem de versão só quando muda uma regra citada, e o resumo junta trocas seguidas", () => {
  const v = (versao, regra, antes, depois) => ({ versao, em: "", mudou: [{ regra, antes, depois }] });
  assert.equal(versaoLegal("0.2", []), "0.2"); assert.equal(versaoLegal("0.2", [v(2, "COMPANY_FEE", 10, 12), v(3, "SEATS_MAX", 20, 30)]), "0.2"); assert.equal(versaoLegal("0.2", [v(2, "CONFIRM_FROM", 12, 10), v(4, "SEATS_MAX", 20, 30)]), "0.2.2");
  assert.deepEqual(mudancasLegais("autonomo", [v(3, "CONFIRM_FROM", 10, 8), v(2, "CONFIRM_FROM", 12, 10)]), [["Confirmação abre antes do início", "Antes: 12 horas. Agora: 8 horas."]]);
  assert.deepEqual(mudancasLegais("autonomo", [v(3, "CONFIRM_FROM", 10, 12), v(2, "CONFIRM_FROM", 12, 10)]), [], "voltou ao que era");
  const duas = [v(2, "CONFIRM_FROM", 12, 10), v(3, "ADVANCE_FEE", 2, 3)], nomes = (p, l) => mudancasLegais(p, l).map(([n]) => n);
  assert.deepEqual([nomes("autonomo", duas), nomes("empresa", duas), nomes("empresa", [duas[1]])], [["Confirmação abre antes do início", "Taxa para antecipar"], ["Confirmação abre antes do início"], ["Taxa para antecipar"]]);
});
