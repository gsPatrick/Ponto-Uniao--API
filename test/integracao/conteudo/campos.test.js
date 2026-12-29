/**
 * Troca cada campo que o painel mostra e procura o texto novo em cada lugar onde ele diz que aparece.
 * Campo novo entra sozinho aqui: basta estar em config/conteudo/campos.js. Lugar novo precisa dizer a fonte em FONTES.
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { CAMPOS, LUGARES, NOMES_CONTEUDO, PEDEM_SENHA } from "../../../src/config/conteudo/campos.js";
import { AVISOS } from "../../../src/config/conteudo/avisos.js";
import { EDITAVEL } from "../../../src/config/conteudo/index.js";
import { LISTAS } from "../../../src/config/conteudo/listas.js";
import { POR_CHAVE } from "../../../src/features/equipe-apoio/equipe-apoio.constants.js";
import * as painelDeAvisos from "../../../src/features/avisos/avisos-painel.service.js";
import { mandarEmail } from "../../../src/features/emails/emails.service.js";
import { EXEMPLOS_EMAIL } from "../../../src/templates/email/exemplos.js";
import { montarDeAgora } from "../../../src/features/emails/emails-textos.service.js";
import { enviados } from "../../../src/providers/email/index.js";
import { guardarSenha } from "../../../src/utils/cripto.js";
import { CNPJ, descer, limpar, navegador, novaEquipe, novoAutonomo, SENHA, subir, trocarConteudo } from "../../apoio/index.js";

before(subir); after(descer); beforeEach(limpar);
const json = async (n, rota) => JSON.stringify((await n.get(rota)).corpo);
const FONTES = {
  config: () => json(navegador(), "/v1/config"), cursos: ({ pessoa }) => json(pessoa.n, "/v1/cursos"), aula: ({ pessoa }) => json(pessoa.n, `/v1/cursos/${EDITAVEL.cursos[0].id}`), dicas: ({ pessoa }) => json(pessoa.n, "/v1/comunidade/dicas?limite=50"), seguro: ({ pessoa }) => json(pessoa.n, "/v1/seguro"),
  recusas: ({ equipe }) => json(equipe.n, "/v1/equipe/recusas"), motivos: ({ equipe }) => json(equipe.n, "/v1/equipe/motivos"),
  email: async () => { await mandarEmail("ana@exemplo.com", "codigo-cadastro", { codigo: "482913", minutos: 10 }); return JSON.stringify(enviados.at(-1)); },
  // Todos os exemplos juntos: cada situação do e-mail (com data, sem data, vencida) mostra um pedaço.
  emails: async () => JSON.stringify(await Promise.all(EXEMPLOS_EMAIL.map((x) => montarDeAgora(x.modelo, x.dados)))),
  // A prévia usa o mesmo caminho do aviso de verdade. Os canais, no jeito em que `marca` procura.
  avisos: async () => {
    const previas = []; for (const id of Object.keys(AVISOS)) previas.push(await painelDeAvisos.previa(id, {}));
    return JSON.stringify([previas.map(({ titulo, texto, botao }) => ({ titulo, texto, botao })), Object.fromEntries((await painelDeAvisos.listar()).itens.flatMap((i) => i.canais.map((c) => [`${i.modelo}.${c.id}`, c.ligado])))]);
  },
};
let serie = 0;
/** [o que mandar, o que procurar]. Cada marca é única. */
function marca(campo, atual) {
  const n = ++serie, letras = [...String(n)].map((d) => "abcdefghij"[d]).join("");
  const por = {
    linha: () => { const t = `Marca ${letras}${campo.min ? " da equipe" : ""}`.slice(0, campo.max); return [[t, ...(campo.pede ?? []).map((k) => `{${k}}`)].join(" "), t]; }, whatsapp: () => ["(11) 98765-4321", "5511987654321"], telefone: () => ["0800 123 4567", "08001234567"], email: () => [`marca-${letras}@pontouniao.com.br`, `marca-${letras}@pontouniao.com.br`],
    cnpj: () => [CNPJ, CNPJ.replace(/\W/g, "")], simNao: () => [!atual, `"${campo.campo}":${!atual}`], "endereco-web": () => [`https://www.instagram.com/${letras}`, `https://www.instagram.com/${letras}`],
  };
  if (campo.campo === "versao") return NUMERO[campo.chave];
  if (campo.tipo === "numero") return campo.campo === "*.number" ? ["19283", "19283"] : campo.max < 77 ? [atual - 1, `"${campo.campo}":${atual - 1}`] : [77, "77"];
  if (campo.tipo === "escolha") { const outra = campo.opcoes.find((o) => o !== atual); return [outra, outra]; }
  return (por[campo.tipo] ?? por.linha)();
}
const NUMERO = { legal: ["7.7", "7.7"], novidades: ["77.7.7", "77.7.7"] };
/** Põe a marca no primeiro item de cada lista e na primeira área. */
function por(valor, partes, novo) {
  const [p, ...resto] = partes, k = p === "*" ? Object.keys(valor)[0] : p;
  valor[k] = resto.length ? por(valor[k], resto, novo) : typeof valor[k] === "object" ? Object.assign(valor[k], { 0: novo }) : novo;
  return valor;
}
const pegar = (v, partes) => partes.reduce((x, p) => x[p === "*" ? Object.keys(x)[0] : p], v);
/** Lista vazia não tem onde pôr a marca. E minuta só desliga com tudo preenchido: tem teste próprio. */
const PREPARO = { cursos: (v) => v.map((c, i) => (i ? c : { ...c, lessons: [{ id: "aula", type: "leitura", title: "Aula", text: "Texto.", name: "foto.jpg" }] })), contatos: (v) => ({ ...v, redes: [{ rede: "instagram", url: "https://instagram.com/x" }] }), legal: (v) => ({ ...v, versao: "3.0" }) };
const FORA = { "seguro.imagem": "seguro-imagem.test.js", "camiseta.tamanhos.*.ligado": "listas-do-sistema.test.js", "legal.minuta": "conteudos.test.js", "site.secoes.*.ligado": "site.test.js", "site.escala.fonteUrl": "site.test.js",
  ...Object.fromEntries(["limites.nome", "limites.lugar", "limites.denunciasParaEsconder", "assuntos.*.ligado", "motivos.*.ligado"].map((c) => [`comunidade.${c}`, "pessoas.test.js"])) };

/** Fixo não desliga, e grupo não muda: listas-editaveis.test.js liga, desliga e procura. Aviso que muda o dia fica com o sino: avisos-editaveis.test.js. O texto do bloqueio só aparece na conta bloqueada: texto-do-bloqueio.test.js. */
const temTesteProprio = (chave, campo) => !!FORA[`${chave}.${campo}`] || chave === "bloqueio" || (LISTAS.includes(chave) && /\.(ligado|uso|soFoto|grupo)$/.test(campo)) || (chave === "avisos" && campo.endsWith(".sino") && AVISOS[campo.split(".")[0]].umFica);

for (const [chave, campos] of Object.entries(CAMPOS)) test(`${chave}: cada campo trocado aparece em todo lugar que diz`, async () => {
  const equipe = await novaEquipe(), pessoa = await novoAutonomo(); await equipe.conta.update({ senhaHash: await guardarSenha(SENHA) });
  // Todas as marcas de uma vez: uma leitura por lugar, e não uma por campo.
  const procurar = [], inicial = structuredClone(EDITAVEL[chave]);
  const valor = campos.reduce((v, c) => {
    if (temTesteProprio(chave, c.campo)) return v;
    const partes = c.campo.split("."), [novo, acha] = marca({ ...c, chave }, pegar(v, partes));
    for (const lugar of c.onde) procurar.push([c, lugar, acha]);
    return por(v, partes, novo);
  }, PREPARO[chave]?.(inicial) ?? inicial);
  if (chave === "contatos") valor.redes = [{ rede: "instagram", url: valor.redes[0].url }]; // a rede e o endereço precisam combinar
  if (campos.every((c) => temTesteProprio(chave, c.campo))) return;
  const r = await trocarConteudo(equipe.n, chave, valor, { senha: SENHA }); assert.equal(r.status, 200, JSON.stringify(r.corpo).slice(0, 500));
  // A linha dos contatos só existe no rodapé com algum preenchido.
  if (chave === "emails") assert.equal((await trocarConteudo(equipe.n, "contatos", (v) => ({ ...v, telefone: "0800 123 4567" }), { senha: SENHA })).status, 200);
  const lidos = {};
  for (const [c, lugar, acha] of procurar) {
    const { fonte } = LUGARES[lugar]; lidos[fonte] ??= await FONTES[fonte]({ pessoa, equipe });
    if (chave === "contatos" && c.campo === "redes.*.rede") continue;
    assert.ok(lidos[fonte].includes(acha), `${chave}.${c.campo} não apareceu em ${lugar}: ${acha}`);
  }
});
test("a lista de campos cobre tudo o que se pode trocar: nenhum texto fica sem descrição", () => {
  assert.deepEqual([...Object.keys(CAMPOS), "funcoes", "regras"].toSorted(), Object.keys(POR_CHAVE).toSorted()); assert.deepEqual(Object.keys(NOMES_CONTEUDO).toSorted(), Object.keys(CAMPOS).toSorted());
  const faltam = [];
  const andar = (v, caminho, chave) => {
    if (Array.isArray(v) || (v && typeof v === "object")) return Object.entries(v).forEach(([k, x]) => andar(x, [...caminho, k], chave));
    const escrito = caminho.join("."), serve = CAMPOS[chave].some(({ campo }) => { const p = campo.split("."); return p.every((x, i) => x === "*" || x === caminho[i]) && (p.length === caminho.length || p.at(-1) === "*"); });
    if (!serve && !/(^|\.)id$/.test(escrito) && !/^etapas\.\w+\.\d+\.0$/.test(escrito)) faltam.push(`${chave}.${escrito}`);
  };
  for (const chave of Object.keys(CAMPOS)) andar(EDITAVEL[chave], [], chave);
  assert.deepEqual(faltam, []);
});
test("GET /conteudos/campos: dá para montar a tela só com ela", async () => {
  const { n } = await novaEquipe(), { campos, semContato, lugares } = (await n.get("/v1/equipe/conteudos/campos")).corpo;
  const w = campos.find((c) => c.chave === "contatos" && c.campo === "whatsapp"); assert.deepEqual([w.tipo, w.pedeSenha, w.grupo, w.obrigatorio], ["whatsapp", true, "Contatos", false]); assert.ok(w.vazio && w.onde.every((o) => o.id && o.nome));
  assert.equal(semContato, true, "sem contato, o painel avisa"); assert.ok(lugares.length > 10); assert.ok(campos.every((c) => c.nome && c.tipo && c.onde.length));
  assert.deepEqual([...new Set(campos.filter((c) => c.pedeSenha).map((c) => c.chave))].toSorted(), PEDEM_SENHA.toSorted());
  assert.ok(!JSON.stringify(campos).includes("Patrick"), "o crédito de quem desenvolveu não é campo");
});
/** Os tamanhos que a tela mostra são os que a API confere. */
test("o tamanho máximo de cada texto é o que a API aceita", () => {
  for (const [chave, campos] of Object.entries(CAMPOS)) for (const c of campos.filter((x) => ["linha", "texto"].includes(x.tipo) && x.campo !== "versao" && !x.campo.endsWith("body.*"))) {
    const base = (tam) => { const v = chave === "cursos" ? PREPARO.cursos(structuredClone(EDITAVEL.cursos)) : structuredClone(EDITAVEL[chave]); if (chave === "legal") Object.assign(v, { versao: "9.0" }); return por(v, c.campo.split("."), "a".repeat(tam)); };
    assert.equal(POR_CHAVE[chave].safeParse(base(c.max)).success, true, `${chave}.${c.campo} com ${c.max}`); assert.equal(POR_CHAVE[chave].safeParse(base(c.max + 1)).success, false, `${chave}.${c.campo} com ${c.max + 1}`);
  }
});
