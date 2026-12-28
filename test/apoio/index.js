/** Sobe a API em uma porta livre, limpa o banco de teste e finge os serviços de fora. */
import { env } from "../../src/config/env.js";
import { sequelize } from "../../src/models/index.js";
import { enviados, simular } from "../../src/providers/email/index.js";
import { acertar } from "../../src/utils/relogio.js";
import { atualizar, esquecer } from "../../src/features/conteudo/conteudo-atual.service.js";
import { publicarRegras } from "../../src/features/regras/regras.service.js";
import { VERSAO_LEGAL } from "../../src/config/regras.js";
import { esquecerVersoes } from "../../src/config/regras-versoes.js";
import { app } from "../../app.js";

if (!new URL(env.DATABASE_URL).pathname.endsWith("_test")) throw new Error("Os testes só rodam em um banco que termine em _test");

const real = globalThis.fetch;
export const fora = { cepFora: false, cnpjFora: false, cnpjInativo: false, posicaoFora: false, posicoes: {}, perguntas: [] };
const responder = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status });
globalThis.fetch = async (url, opcoes) => {
  const u = String(url);
  if (u.startsWith("http://127.0.0.1")) return real(url, opcoes);
  if (u.includes("viacep")) { if (fora.cepFora) throw new Error("fora"); return responder(u.includes("99999999") ? { erro: true } : { logradouro: "Praça da Sé", bairro: "Sé", localidade: "São Paulo", uf: "SP" }); }
  if (u.includes("awesomeapi")) {
    fora.perguntas.push(u); if (fora.posicaoFora) throw new Error("fora");
    const p = fora.posicoes[u.slice(-8)]; return p ? responder({ lat: String(p[0]), lng: String(p[1]) }) : responder({ code: "not_found" }, 404);
  }
  if (u.includes("/cep/")) throw new Error("fora");
  if (u.includes("/cnpj/")) {
    if (fora.cnpjFora) throw new Error("fora");
    return responder({ razao_social: "MERCADO MODELO LTDA", nome_fantasia: "MERCADO MODELO", descricao_situacao_cadastral: fora.cnpjInativo ? "BAIXADA" : "ATIVA", cep: "01001000", logradouro: "SE", descricao_tipo_de_logradouro: "PRACA", numero: "1", bairro: "SE", municipio: "SAO PAULO", uf: "SP", qsa: [{ nome_socio: "SEGREDO" }] });
  }
  throw new Error(`endereço inesperado: ${u}`);
};

let servidor;
export async function subir() { servidor = app.listen(0, "127.0.0.1"); await new Promise((r) => servidor.once("listening", r)); }
export async function descer() { await new Promise((r) => { servidor.close(r); servidor.closeAllConnections(); }); await sequelize.close(); }
/** Só no banco de teste dá para tirar versões: o gatilho é desligado e religado na mesma transação. */
async function voltarRegras() {
  if (await M.RegraVersao.max("versao") === 1) return;
  await sequelize.transaction(async (transaction) => {
    for (const s of ["ALTER TABLE regras_versoes DISABLE TRIGGER regras_versoes_fixas", "DELETE FROM regras_versoes WHERE versao > 1", "ALTER TABLE regras_versoes ENABLE TRIGGER regras_versoes_fixas"]) await sequelize.query(s, { transaction });
  });
  esquecerVersoes(); esquecer();
}
/** Deixa só os valores iniciais do conteúdo. */
async function voltarConteudos() {
  if (!(await M.ConteudoVersao.count({ where: { inicial: false } }))) return;
  await sequelize.transaction(async (transaction) => {
    for (const s of ["ALTER TABLE conteudos_versoes DISABLE TRIGGER conteudos_versoes_fixas", "DELETE FROM conteudos_versoes WHERE NOT inicial", "ALTER TABLE conteudos_versoes ENABLE TRIGGER conteudos_versoes_fixas"]) await sequelize.query(s, { transaction });
  });
  esquecer();
}
/** Como o painel faria, com a senha SENHA quando a chave pede. `mudar` recebe o valor de agora. Devolve a resposta da rota. */
export async function trocarConteudo(n, chave, mudar, extra = {}) {
  const { valor, versao } = (await n.get(`/v1/equipe/conteudos/${chave}`)).corpo;
  return n.put(`/v1/equipe/conteudos/${chave}`, { base: versao, motivo: "teste", valor: typeof mudar === "function" ? mudar(structuredClone(valor)) : mudar, ...extra });
}
/** Publica uma versão nova, como o painel faria: trocarRegras({ RESERVA_DIAS: 9 }). Devolve o número dela. */
export async function trocarRegras(valores) { return (await publicarRegras({ id: null, email: "teste" }, { valores, motivo: "teste" })).versao; }
/** Estas e as que dependem delas, direto ou por outra. Tabela nova que ficar de fora é acusada em test/integracao/migracoes/limpeza.test.js. */
const DEPENDENTES = `WITH RECURSIVE t(id) AS (SELECT unnest(ARRAY['emails','contas','empresas','posicoes_cep','limites','auditoria','tarefas','arquivos_apagar','registros_acesso','usos']::regclass[])::oid
  UNION SELECT c.conrelid FROM pg_constraint c JOIN t ON c.confrelid = t.id AND c.contype = 'f') SELECT id::regclass::text AS nome FROM t ORDER BY 1`;
let tabelas;
/**
 * 25/12/2026. TRUNCATE troca os arquivos de todas as tabelas e índices a cada teste: um só ponto de gravação do Postgres teve 198 mil
 * arquivos para gravar, o disco parou, e a limpeza passava dos 15 segundos. Apagar linhas não cria arquivo.
 * A trava faz fila com o que o teste anterior deixou rodando, e quem gravar depois esbarra na conta que não existe mais.
 */
async function esvaziar() {
  tabelas ??= (await sequelize.query(DEPENDENTES))[0].map((t) => t.nome);
  await sequelize.transaction(async (transaction) => {
    await sequelize.query(`LOCK TABLE ${tabelas.join(", ")} IN SHARE ROW EXCLUSIVE MODE`, { transaction });
    await sequelize.query("SET LOCAL session_replication_role = replica", { transaction }); // sem gatilho: há tabela que não deixa apagar
    await sequelize.query(tabelas.map((t) => `DELETE FROM ${t}`).join("; "), { transaction });
  });
}
export async function limpar() {
  await esvaziar();
  await voltarRegras();
  await voltarConteudos();
  await atualizar(); // a limpeza leva junto as trocas da equipe
  enviados.length = 0; simular.erro = null; acertar(); Object.assign(fora, { cepFora: false, cnpjFora: false, cnpjInativo: false, posicaoFora: false, posicoes: {}, perguntas: [] });
}
limpar.DEPENDENTES = DEPENDENTES; // para o teste da limpeza
/**
 * [o que voltou, quantas consultas fez ao banco]. Diferente do tempo, não muda com o computador ocupado.
 * 25/12/2026: a API relê regras e textos a cada cinco segundos, e com a máquina lenta a releitura caía no meio da conta: 42 em vez de 41.
 * Por isso relê antes de contar. Um pedido por vez: vários juntos podem passar dos cinco segundos.
 */
export async function contarConsultas(fazer) {
  await atualizar();
  const antes = sequelize.options.logging; let n = 0;
  sequelize.options.logging = () => { n++; };
  try { return [await fazer(), n]; } finally { sequelize.options.logging = antes; }
}
/** Um navegador: guarda os próprios cookies. */
export function navegador(cabecalhos = {}) {
  const cookies = new Map();
  const pedir = async (method, caminho, corpo, extra = {}) => {
    const bruto = Buffer.isBuffer(corpo);
    const res = await fetch(`http://127.0.0.1:${servidor.address().port}/api${caminho}`, {
      method, body: corpo === undefined ? undefined : bruto ? corpo : JSON.stringify(corpo),
      headers: { ...(corpo !== undefined && { "content-type": bruto ? "application/octet-stream" : "application/json" }), cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...cabecalhos, ...extra },
    });
    for (const c of res.headers.getSetCookie()) { const [par] = c.split(";"); const i = par.indexOf("="); const [k, v] = [par.slice(0, i), par.slice(i + 1)]; if (v) cookies.set(k, v); else cookies.delete(k); }
    const dados = Buffer.from(await res.arrayBuffer());
    const json = /json/.test(res.headers.get("content-type") || "");
    return { status: res.status, corpo: json ? JSON.parse(dados) : dados, cabecalhos: res.headers };
  };
  /** A tela ao vivo: { eventos: [[nome, dados]], fechar }. */
  const ouvir = async (caminho) => {
    const parar = new AbortController(), eventos = [], res = await fetch(`http://127.0.0.1:${servidor.address().port}/api${caminho}`, { headers: { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...cabecalhos }, signal: parar.signal });
    let resto = ""; (async () => { try { for await (const p of res.body) { resto += Buffer.from(p); const partes = resto.split("\n\n"); resto = partes.pop(); for (const x of partes) { const e = /event: (.+)/.exec(x)?.[1]; if (e) eventos.push([e, JSON.parse(/data: (.+)/.exec(x)[1])]); } } } catch { /* fechado */ } })();
    return { eventos, fechar: () => parar.abort() };
  };
  return { cookies, ouvir, get: (c, h) => pedir("GET", c, undefined, h), post: (c, b, h) => pedir("POST", c, b, h), put: (c, b, h) => pedir("PUT", c, b, h), patch: (c, b, h) => pedir("PATCH", c, b, h), delete: (c, b, h) => pedir("DELETE", c, b, h) };
}
export const codigoPara = (email) => enviados.filter((e) => e.para === email && /código/.test(e.texto)).at(-1)?.texto.match(/\b\d{6}\b/)[0];
export const SENHA = "senha-de-teste-1";
export const CPF = "529.982.247-25", CPF2 = "111.444.777-35", CNPJ = "12.ABC.345/01DE-35";

export async function contaNova({ tipo = "autonomo", email = "ana@exemplo.com", ...doc } = {}) {
  const n = navegador();
  const documento = tipo === "empresa" ? { cnpj: CNPJ } : { cpf: CPF };
  const r = await n.post("/v1/acesso/cadastro", { tipo, email, senha: SENHA, aceite: VERSAO_LEGAL, ...documento, ...doc });
  if (r.status !== 201) return { n, r };
  return { n, r: await n.post("/v1/acesso/codigo/conferir", { email, uso: "cadastro", code: codigoPara(email) }) };
}

/* Fábricas: criam direto no banco, já com sessão aberta. */
import { randomUUID } from "node:crypto";
import * as M from "../../src/models/index.js";
import { cifrarTexto, indice, resumo, segredo } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { diaEm, instante, somarDias } from "../../src/utils/tempo.js";

let serie = 0;
/** Navegador já dentro da conta. Só serve para os testes. */
export async function entrarComo(conta) {
  const token = segredo();
  await M.Sessao.create({ contaId: conta.id, tipo: conta.tipo, tokenHash: resumo(token), ultimoAcesso: agora(), criadoEm: agora() });
  const n = navegador({ authorization: `Bearer ${token}` });
  return conta.tipo === "equipe" ? sempreDentro(n, resumo(token)) : n;
}
/** A sessão da equipe dura horas, e muitos testes adiantam dias: aqui ela entra de novo antes do pedido. O prazo é testado em seguranca/login-unico.test.js. */
function sempreDentro(n, tokenHash) {
  let ultima = agora();
  const antes = (pedir) => async (...tudo) => {
    if (Math.abs(agora() - ultima) > 36e5) { ultima = agora(); await M.Sessao.update({ ultimoAcesso: ultima, criadoEm: ultima }, { where: { tokenHash } }); }
    return pedir(...tudo);
  };
  return { cookies: n.cookies, ...Object.fromEntries(["get", "post", "put", "patch", "delete"].map((m) => [m, antes(n[m])])) };
}
const criarConta = (tipo, extra) => M.Conta.create({ tipo, email: `${tipo}${++serie}@exemplo.com`, senhaHash: "x", emailConfirmadoEm: agora(), ...extra });
export async function novoAutonomo(extra = {}) {
  const conta = await criarConta("autonomo", { cpfCifrado: cifrarTexto("52998224725"), cpfIndice: indice(randomUUID()) });
  const autonomo = await M.Autonomo.create({ contaId: conta.id, nome: `Pessoa ${serie}`, apelido: "", pixTipo: "cpf", pixCifrado: cifrarTexto("52998224725"), camisetaEm: agora(), ...extra });
  return { conta, autonomo, n: await entrarComo(conta) };
}
export async function novaEmpresa({ unidades = ["Centro"], ...extra } = {}) {
  const empresa = await M.Empresa.create({ nome: `Mercado ${++serie}`, razao: "Mercado Ltda", cnpj: String(serie).padStart(14, "0"), email: "loja@exemplo.com", segmento: "mercado", desde: "2026-01-01", emailFatura: "loja@exemplo.com", pagamento: "boleto", ...extra });
  const us = [];
  for (const nome of unidades) us.push(await M.Unidade.create({ empresaId: empresa.id, nome, endereco: "Rua Exemplo, 100" }));
  return { empresa, unidades: us, ...(await novoGestor(empresa, "dono")) };
}
export async function novoGestor(empresa, papel, unidadeId = null) {
  const conta = await criarConta("gestor");
  const gestor = await M.Gestor.create({ empresaId: empresa.id, contaId: conta.id, unidadeId, nome: `Gestor ${serie}`, email: conta.email, papel, aceitoEm: agora() });
  return { conta, gestor, n: await entrarComo(conta) };
}
/** `dono`: só ele mexe no gateway de pagamento. */
export async function novaEquipe({ dono = false } = {}) { const conta = await criarConta("equipe"); if (dono) await conta.update({ donoEquipe: true }); return { conta, n: await entrarComo(conta) }; }
/** `emHoras`: quanto falta para começar (negativo se já começou). `pessoas`: [[conta, situacao, campos]] */
export async function novaMissao({ empresa, unidade, emHoras = 24, horas = 4, vagas = 2, funcao = "caixa", centavos = 2000, codigo = "123456", pessoas = [], ...extra }) {
  const inicioEm = new Date(Math.floor((agora().getTime() + emHoras * 36e5) / 6e4) * 6e4);
  const dia = diaEm(inicioEm);
  const inicioMin = Math.round((inicioEm - instante(dia, 0)) / 6e4);
  const m = await M.Missao.create({
    empresaId: empresa.id, unidadeId: unidade.id, funcao, dia, inicioMin, duracaoMin: horas * 60, inicioEm, fimEm: new Date(inicioEm.getTime() + horas * 36e5), fuso: "America/Sao_Paulo",
    vagas, valorHoraCentavos: centavos, adicional: 0, notas: "", endereco: unidade.endereco, exige: null, oferece: [], codigoCifrado: cifrarTexto(codigo), lote: randomUUID(), publicadaPorNome: "Gestor", pagaAntes: false, ...extra,
  });
  for (const [conta, situacao, campos] of pessoas) await M.Participacao.create({ missaoId: m.id, contaId: conta.id, situacao, ...campos });
  return m;
}
/** O comprovante que a empresa anexa antes de dizer que pagou a recarga. */
export async function comprovar(id) {
  const { pedidaPor } = await M.Cobranca.findByPk(id), { contaId } = await M.Gestor.findByPk(pedidaPor);
  return M.Arquivo.create({ contaId, papel: `recarga:${id}`, mime: "application/pdf", tamanho: 1, situacao: "pronto" });
}
export { M as modelos, somarDias };
