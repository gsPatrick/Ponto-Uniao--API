/** As contas do teste ligado: três volumes por área, o admin e as que mostram cada resposta da entrada. Todas com a senha SENHA. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { modelos as M, novaMissao, SENHA } from "../apoio/index.js";
import { semearAutonomo } from "./autonomo.js";
import { semearDiaEDinheiro } from "./dia-e-dinheiro.js";
import { semearEmpresa } from "./empresa.js";
import { semearPessoasEAjustes } from "./pessoas-e-ajustes.js";
import { semearExtremo } from "../carga/semear.js";
import { cifrarTexto, guardarSenha, indice } from "../../src/utils/cripto.js";
import { agora } from "../../src/utils/relogio.js";
import { DOCUMENTOS_LEGAIS, VERSAO_LEGAL } from "../../src/config/regras.js";
import { proximoRepasse } from "../../src/utils/calendario.js";
import { diaEm, instante } from "../../src/utils/tempo.js";

export const CONTAS = {
  "autonomo-zero@exemplo.com": "autônomo que acabou de chegar", "autonomo-comum@exemplo.com": "autônomo com reservas, ganhos e avisos", "autonomo-extremo@exemplo.com": "autônomo com os campos no limite e listas longas",
  "empresa-zero@exemplo.com": "empresa sem unidade nem missão", "empresa-comum@exemplo.com": "empresa com duas unidades e saldo", "empresa-extremo@exemplo.com": "empresa com 40 unidades, 30 gestores e 600 missões",
  "gerente@exemplo.com": "gerente de uma unidade da empresa comum", "financeiro@exemplo.com": "financeiro da empresa comum", "admin@exemplo.com": "admin, dono da equipe", "equipe@exemplo.com": "admin que não é dono",
  "duas@exemplo.com": "a mesma pessoa como autônomo e como empresa", "suspensa@exemplo.com": "conta que a equipe desativou", "sem-empresa@exemplo.com": "gestor que saiu da empresa",
  "empresa-equipe@exemplo.com": "empresa com uma pessoa em cada situação da equipe", "empresa-sai@exemplo.com": "empresa de uma pessoa só, com um convite de antes do endereço refeito",
};
const PALAVRAS = "Procure a pessoa responsável na entrada de serviço e avise que chegou para a missão. ";
const texto = (n) => PALAVRAS.repeat(Math.ceil(n / PALAVRAS.length)).slice(0, n).trim();
let serie = 0;

export async function semearContas() {
  const senhaHash = await guardarSenha(SENHA), cpf = cifrarTexto("52998224725");
  const conta = async (tipo, email, mais) => { const c = await criar(tipo, email, mais); if (tipo !== "equipe") await M.Aceite.create({ contaId: c.id, versao: VERSAO_LEGAL, documentos: DOCUMENTOS_LEGAIS[tipo], ip: "" }); return c; }; // quem se cadastra aceita os termos: sem isto, a folha deles cobre todas as telas
  const criar = (tipo, email, mais) => M.Conta.create({ tipo, email, senhaHash, emailConfirmadoEm: agora(), ...(tipo === "autonomo" && { cpfCifrado: cpf, cpfIndice: indice(randomUUID()) }), ...mais });
  const autonomo = async (email, nome, { conta: daConta, ...mais } = {}) => { const c = await conta("autonomo", email, daConta); await M.Autonomo.create({ contaId: c.id, nome, apelido: "", camisetaEm: email.startsWith("faz-atraso") ? null : new Date(), ...mais }); return c; };
  const gestor = async (empresa, email, nome, papel, { unidadeId = null, ...mais } = {}) => { const c = await conta("gestor", email); await M.Gestor.create({ empresaId: empresa.id, contaId: c.id, unidadeId, nome, email, papel, aceitoEm: agora(), ...mais }); return c; };
  const empresa = async (email, nome, unidades = []) => {
    const e = await M.Empresa.create({ nome, razao: `${nome} Ltda`, cnpj: String(11222333000100 + ++serie), telefone: "1130000000", email, segmento: "mercado", desde: "2026-01-05", emailFatura: email, pagamento: "pix", modo: "saldo" }), us = [];
    for (const u of unidades) us.push(await M.Unidade.create({ empresaId: e.id, nome: u, cep: "01001000", endereco: "Praça da Sé, 100, Sé", chegada: "Entre pela lateral." }));
    await gestor(e, email, "Sônia Prates", "dono");
    return { empresa: e, unidades: us };
  };
  const pix = { pixTipo: "cpf", pixCifrado: cpf };

  // Sem dados
  await autonomo("autonomo-zero@exemplo.com", "Zélia Nunes");
  await empresa("empresa-zero@exemplo.com", "Mercado Novo");
  // Comum
  const ana = await autonomo("autonomo-comum@exemplo.com", "Ana Ribeiro", { apelido: "Ana", telefone: undefined, ...pix }), bia = await autonomo("outra-pessoa@exemplo.com", "Beatriz Lima", pix);
  const loja = await empresa("empresa-comum@exemplo.com", "Mercado Modelo", ["Centro", "Vila Nova"]), [centro, vila] = loja.unidades;
  await gestor(loja.empresa, "gerente@exemplo.com", "Gil Moura", "gerente", { unidadeId: vila.id }); await gestor(loja.empresa, "financeiro@exemplo.com", "Fábio Reis", "financeiro");
  for (const u of loja.unidades) await M.Movimento.create({ unidadeId: u.id, tipo: "recarga", centavos: 500000, por: "Sônia Prates", texto: "Pix", chave: randomUUID(), em: agora() });
  const missao = (unidade, emHoras, mais = {}) => novaMissao({ empresa: loja.empresa, unidade, emHoras, taxaPct: 10, notas: "Procure a Sônia na entrada.", ...mais });
  await missao(centro, 26); await missao(vila, 50, { funcao: "reposicao", centavos: 1800 }); await missao(centro, 74, { funcao: "estoque", centavos: 1800, vagas: 3 });
  await missao(centro, 30, { funcao: "limpeza", pessoas: [[ana, "reservada"], [bia, "confirmada"]] });
  await passado({ loja: loja.empresa, unidade: centro, pessoa: ana, quantas: 14 });
  await M.Evento.create({ contaId: ana.id, tipo: "horas", titulo: "Horas confirmadas", texto: "A loja confirmou as suas horas.", em: agora() }).catch(() => {});
  // Extremo: a rede de test/carga, com os textos no limite de cada campo
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
  try {
    await semearExtremo(c);
    const rede = await M.Empresa.findOne({ where: { cnpj: "extremo" } });
    await rede.update({ nome: texto(40), razao: texto(80), cnpj: "11222333000181", telefone: "11930000000", email: "empresa-extremo@exemplo.com", emailFatura: "empresa-extremo@exemplo.com", sobre: texto(160) });
    await c.query("UPDATE contas SET senha_hash = $1 WHERE email LIKE 'extremo%' OR email LIKE 'rede%'", [senhaHash]);
    await c.query("UPDATE contas SET email = 'empresa-extremo@exemplo.com' WHERE email = 'extremo1@exemplo.com'"); await c.query("UPDATE gestores SET email = 'empresa-extremo@exemplo.com', nome = $1 WHERE email = 'extremo1@exemplo.com'", [texto(50)]);
    await c.query("UPDATE contas SET email = 'autonomo-extremo@exemplo.com' WHERE email = 'rede1@exemplo.com'");
    await c.query("UPDATE missoes SET notas = $2 WHERE empresa_id = $1", [rede.id, texto(280)]); await c.query("UPDATE unidades SET endereco = $2, chegada = $2 WHERE empresa_id = $1", [rede.id, texto(140)]);
    await c.query("INSERT INTO movimentos (unidade_id, tipo, centavos, texto, chave, em) SELECT id, 'recarga', 99999900, 'Pix', 'ligado-' || id, now() - interval '30 days' FROM unidades WHERE empresa_id = $1", [rede.id]);
    const cheia = await M.Conta.findOne({ where: { email: "autonomo-extremo@exemplo.com" } });
    await M.Autonomo.update({ nome: texto(60), apelido: texto(20), bio: texto(160), endereco: texto(90) }, { where: { contaId: cheia.id } });
    await ganhosDoPassado(c, cheia.id);
    await c.query("ANALYZE");
  } finally { await c.end(); }
  // Equipe e as respostas da entrada
  const equipe = await conta("equipe", "admin@exemplo.com", { donoEquipe: true }); await conta("equipe", "equipe@exemplo.com");
  await autonomo("duas@exemplo.com", "Dora Alves", pix); await gestor(loja.empresa, "duas@exemplo.com", "Dora Alves", "gerente", { unidadeId: centro.id });
  await autonomo("suspensa@exemplo.com", "Sílvio Couto", { conta: { situacao: "desativada", motivo: "equipe" } });
  await gestor(loja.empresa, "sem-empresa@exemplo.com", "Saulo Dias", "gerente", { removidoEm: agora() });
  await semearPessoasEAjustes({ equipe, ana, bia, autonomo, empresa, pix });
  await semearAutonomo({ autonomo, empresa, loja, passado, pix });
  await semearEmpresa({ autonomo, empresa, pix });
  await semearDiaEDinheiro({ equipe });
}
/**
 * Missões que já terminaram. As três últimas a loja confirmou hoje e caem no próximo Pix; duas foram antecipadas; as outras saíram no Pix da semana delas.
 * O dia de cada Pix sai da mesma conta da API (utils/calendario.js), com a regra de agora.
 */
async function passado({ loja, unidade, pessoa, quantas }) {
  const semanas = new Map();
  for (let i = 1; i <= quantas; i++) {
    const m = await novaMissao({ empresa: loja, unidade, emHoras: -24 * i * 2, taxaPct: 10, sobraEm: agora() }), espera = i <= 3, adiantada = i === 4 || i === 5, ok = espera ? agora() : m.fimEm, dia = proximoRepasse(diaEm(ok));
    const p = await M.Participacao.create({ missaoId: m.id, contaId: pessoa.id, situacao: "finalizada", entradaEm: m.inicioEm, saidaEm: m.fimEm, horasOkEm: ok, valorCentavos: 8000, notaPessoa: 5, notaPessoaTexto: "Pontual e atenciosa.", notaPessoaEm: ok });
    let r = null;
    if (adiantada) r = await M.Repasse.create({ contaId: pessoa.id, dia: diaEm(m.fimEm), tipo: "antecipado", centavos: 7840, taxaCentavos: 160, situacao: "pago", pagoEm: m.fimEm });
    else if (!espera) {
      r = semanas.get(dia); if (r) await r.update({ centavos: r.centavos + 8000 }); else semanas.set(dia, r = await M.Repasse.create({ contaId: pessoa.id, dia, tipo: "semanal", centavos: 8000, taxaCentavos: 0, situacao: "pago", semana: dia, pagoEm: instante(dia, 10 * 60) }));
    }
    await M.Ganho.create({ contaId: pessoa.id, participacaoId: p.id, missaoId: m.id, centavos: 8000, repasseId: r?.id, repassePrevisto: adiantada ? diaEm(m.fimEm) : dia });
  }
}
/** Um ganho por missão terminada, já pago, e um Pix por semana. */
async function ganhosDoPassado(c, contaId) {
  await c.query(`INSERT INTO repasses (conta_id, dia, tipo, centavos, situacao, semana, pago_em) SELECT p.conta_id, date_trunc('week', m.dia)::date + 9, 'semanal', sum(4000), 'pago', date_trunc('week', m.dia)::date, now()
    FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.conta_id = $1 AND p.situacao = 'finalizada' GROUP BY 1, 2, 6`, [contaId]);
  await c.query(`INSERT INTO ganhos (conta_id, participacao_id, missao_id, centavos, repasse_id, repasse_previsto) SELECT p.conta_id, p.id, m.id, 4000, r.id, r.dia
    FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN repasses r ON r.conta_id = p.conta_id AND r.semana = date_trunc('week', m.dia)::date WHERE p.conta_id = $1 AND p.situacao = 'finalizada'`, [contaId]);
}
