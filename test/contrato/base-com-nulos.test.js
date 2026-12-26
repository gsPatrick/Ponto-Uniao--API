/**
 * A resposta real da base, em cada volume, contra tudo o que a tela sabe ler: campo a campo, por dentro das listas, e com os nulos.
 * O que a tela aceita sai dos dados de exemplo dela, nos três volumes: se em nenhum deles um campo é nulo, nulo da API reprova aqui.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { descer, entrarComo, limpar, modelos as M, subir } from "../apoio/index.js";
import { doFront } from "../apoio/front.js";
import { semearContas } from "../ligado/contas.js";

const { getSnapshot, startFew } = await doFront("services/missions.js"), { demoMany } = await doFront("services/many.js");
const { DEFAULTS, companyStore } = await doFront("services/settings.js"), { shape } = await doFront("services/live/vazio.js");
before(async () => { await subir(); await limpar(); await semearContas(); }, { timeout: 120_000 }); after(descer);

const tipo = (v) => (Array.isArray(v) ? "lista" : v === null ? "nulo" : typeof v);
/** { "missions.*.people.*.status": Set("string") } de um ou mais retratos. */
function tipos(retratos) {
  const todos = {};
  const andar = (v, onde) => {
    if (onde) (todos[onde] ??= new Set()).add(tipo(v));
    if (Array.isArray(v)) v.forEach((x) => andar(x, `${onde}.*`));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (x !== undefined) andar(x, `${onde ? `${onde}.` : ""}${k}`);
  };
  retratos.forEach((r) => andar(r, "")); return todos;
}
startFew("Ana");
const comum = structuredClone(getSnapshot()); demoMany(true);
const exemplo = structuredClone(getSnapshot());
const TELA = { autonomo: tipos([comum, exemplo, { settings: DEFAULTS }]), empresa: tipos([comum, exemplo, { settings: companyStore.get() }]) };
const base = async (area, email) => (await (await entrarComo(await M.Conta.findOne({ where: { email } }))).get(`/v1/${area}/base`)).corpo;
/** O que a API manda e a tela, pelos exemplos, não espera. */
const estranhos = (area, api) => Object.entries(tipos([api])).flatMap(([onde, vistos]) => { const aceita = TELA[area][onde]; return aceita ? [...vistos].filter((t) => !aceita.has(t)).map((t) => `${onde}: ${t}, e a tela espera ${[...aceita].join(" ou ")}`) : []; });
/** Nulo que a tela trata, e por quê. Cada um foi conferido em quem lê o campo. */
const TRATADOS = {
  "missions.*.people.*.undoUntil": "canUndoAbsent: sem prazo, a tela diz que o prazo para desfazer terminou",
  "missions.*.km": "sem CEP da pessoa não há distância: o cartão some com a linha, e a lista põe por último",
  "settings.termos": "nulo é o exemplo; com a API vem a versão e o que mudou, que components/app/Terms/now.js lê",
  "settings.encerramentoPedidoEm": "a tela só pergunta se há pedido", "settings.enviados": "nulo é o exemplo; a tela lê a lista quando ela vem",
  "settings.turmas": "nulo é o exemplo; com a API vem a lista, que services/live/autonomo-retrato.js põe no formato da tela (prova em turmas-do-autonomo.test.js)",
  "company.units.*": "o exemplo guarda só o nome; as telas leem as unidades em settings.unidades",
};

/** Só vem quando acontece, e a conta semeada não passou por isso: quem prova é o teste da rota. */
const SE_ACONTECER = Object.fromEntries(["needs.rating", "needs.trainings", "needs.seal", "people.*.issue", "people.*.was", "people.*.undoUntil", "people.*.storeRating", "people.*.storeText"].map((k) => [`missions.*.${k}`, "só quando acontece"]));
const NAO_VEM = {
  autonomo: { ...SE_ACONTECER, ...Object.fromEntries(["code", "by", "at", "batch", "prepaid", "taxa", "settled"].map((k) => [`missions.*.${k}`, "é só da loja"])) },
  empresa: { ...SE_ACONTECER, "company.managers.*.name": "as telas leem settings.gestores", "company.managers.*.job": "as telas leem settings.gestores", "company.moves.*.detail": "só no movimento que tem", "company.moves.*.fee": "só no uso com taxa" },
};

for (const [area, volumes] of Object.entries({ autonomo: ["zero", "comum", "extremo"], empresa: ["zero", "comum", "extremo"] })) for (const v of volumes) {
  test(`${area}, ${v}: nenhum campo chega nulo ou de outro tipo sem a tela saber`, async () => {
    const api = await base(area, `${area}-${v}@exemplo.com`);
    assert.deepEqual(estranhos(area, api).filter((x) => !(x.split(":")[0] in TRATADOS)), []);
    assert.deepEqual(estranhos(area, shape(area, api)).filter((x) => !(x.split(":")[0] in TRATADOS)), [], "depois de arrumado pelo site");
  });
}

/** O caminho de cima existe na resposta, e o campo não. */
const faltam = (area, apis) => { const veio = tipos(apis), dono = (o) => o.slice(0, o.lastIndexOf(".")); return Object.keys(TELA[area]).filter((o) => !/^settings\.|^company\.wallet\./.test(o) && !veio[o] && o.includes(".") && !o.endsWith(".*") && veio[dono(o)]); };
for (const area of ["autonomo", "empresa"]) test(`${area}: todo campo dos exemplos vem da API, ou está anotado por que não vem`, async () => {
  const apis = await Promise.all(["comum", "extremo"].map((v) => base(area, `${area}-${v}@exemplo.com`)));
  assert.deepEqual(faltam(area, apis).filter((o) => !(o in NAO_VEM[area])), []);
});
