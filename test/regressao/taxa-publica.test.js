/**
 * 25/12/2026: GET /v1/config, que responde sem login, trazia "A taxa do Ponto União é de 10%" nas dúvidas da empresa e no resumo dos termos.
 * Causa: a frase {taxa} levava o número, e o conteúdo é um só para todo mundo. O autônomo não pode ver quanto a empresa paga.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { descer, limpar, navegador, novaEmpresa, novaEquipe, novaMissao, novoAutonomo, subir, trocarRegras } from "../apoio/index.js";
import { endereco, todasAsRotas } from "../apoio/rotas.js";

before(subir); after(descer); beforeEach(limpar);
const TAXA = 13.37;
/** Sem as datas: 10:00:13.370Z também tem o número. */
const temTaxa = (corpo) => (JSON.stringify(corpo ?? "") ?? "").replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g, "").match(/.{0,60}(?<!\d)13[.,]37(?!\d).{0,20}|"TAXA_MISSAO_PCT"|COMPANY_FEE/)?.[0];

test("nenhuma rota diz a taxa da empresa a quem não entrou, nem quando a equipe usa {taxa} no texto", async () => {
  await trocarRegras({ TAXA_MISSAO_PCT: TAXA });
  const { n: eq } = await novaEquipe(), loja = await novaEmpresa(), visita = navegador(), vazou = [];
  const valor = (await eq.get("/v1/equipe/conteudos")).corpo.itens.find((i) => i.chave === "duvidas").valor;
  valor.empresa[0] = { q: "Tem taxa?", a: "Tem. {taxa}" };
  const r = await eq.put("/v1/equipe/conteudos/duvidas", { valor }); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const abertas = [];
  for (const { metodo, modelo } of todasAsRotas()) {
    const { status, corpo } = await visita[metodo](endereco(modelo), metodo === "get" ? undefined : {});
    if (status < 300) abertas.push(modelo);
    const achou = temTaxa(corpo); if (achou) vazou.push(`${metodo} ${modelo}: ${achou}`);
  }
  assert.deepEqual(vazou, []); assert.ok(abertas.includes("/v1/config"), "a rota pública precisa ter respondido de verdade");
  assert.match(JSON.stringify((await visita.get("/v1/config")).corpo.duvidas.empresa), /Tem\. Você vê a taxa antes de publicar\./);
  assert.equal((await loja.n.get("/v1/regras")).corpo.regras.find((x) => x.regra === "TAXA_MISSAO_PCT").valor, TAXA, "a empresa que entrou continua vendo");
});
test("nenhuma leitura do autônomo que entrou diz a taxa da empresa", async () => {
  await trocarRegras({ TAXA_MISSAO_PCT: TAXA });
  const pessoa = await novoAutonomo(), { empresa, unidades: [u] } = await novaEmpresa(), vazou = [], leu = [];
  const minha = await novaMissao({ empresa, unidade: u, taxaPct: TAXA, pagaAntes: true, pessoas: [[pessoa.conta, "reservada"]] });
  await novaMissao({ empresa, unidade: u, taxaPct: TAXA, pagaAntes: true, emHoras: 48 });
  // eventos segura a conexão aberta: tem teste em avisos.
  for (const { modelo } of todasAsRotas().filter((x) => x.metodo === "get" && x.modelo !== "/v1/eventos")) {
    const { status, corpo } = await pessoa.n.get(endereco(modelo, { id: minha.id, missaoId: minha.id }));
    if (status < 300) leu.push(modelo);
    const achou = temTaxa(corpo); if (achou) vazou.push(`${modelo}: ${achou}`);
  }
  assert.deepEqual(vazou, []); for (const rota of ["/v1/config", "/v1/regras", "/v1/termos"]) assert.ok(leu.includes(rota), rota);
});
