/**
 * A caixa de entrada provisória. Existe só com EMAIL_MODO=caixa: com o servidor de e-mail ligado, ela responde que não existe.
 * Entra com a senha da conta, e mostra só o que é das contas em que aquela senha vale.
 */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../config/database.js";
import { naCaixa } from "../../providers/email/index.js";
import { Conta } from "../../models/index.js";
import { AppError, naoExiste } from "../../utils/app-error.js";
import { cifrarTexto, decifrarTexto, resumo } from "../../utils/cripto.js";
import { agora } from "../../utils/relogio.js";
import { contasDaSenha } from "../acesso/acesso.service.js";

export const DURA_MS = 36e5;
const QUANTAS = 50, PREVIA = 110;
const FOLGA_MS = 5000; // o e-mail é montado logo depois do código, e o vencimento dele sai uns milésimos à frente
const consultar = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
/** Trocou a senha, a caixa aberta com a antiga fecha. */
const marca = (conta) => resumo(conta.senhaHash ?? "").slice(0, 16);
export const exigirLigada = () => { if (!naCaixa()) throw naoExiste("Este endereço não existe na API."); };

export async function entrar(dados, cliente) {
  const contas = await contasDaSenha(dados, cliente);
  return cifrarTexto(JSON.stringify({ uso: "caixa", email: dados.email, ate: agora().getTime() + DURA_MS, contas: contas.map((c) => [c.id, marca(c)]) })).toString("base64url");
}
/** Quem abriu a caixa neste navegador, ou null. */
export async function quemAbriu(passe) {
  let p; try { p = JSON.parse(decifrarTexto(Buffer.from(passe ?? "", "base64url"))); } catch { return null; }
  if (p?.uso !== "caixa" || p.ate <= agora().getTime()) return null;
  const contas = await Conta.findAll({ where: { id: p.contas.map(([id]) => id), excluidaEm: null } });
  const valem = contas.filter((c) => p.contas.some(([id, m]) => id === c.id && m === marca(c)) && (c.tipo !== "equipe" || c.situacao === "ativa"));
  return valem.length ? { email: p.email, ids: valem.map((c) => c.id) } : null;
}
export async function exigirAberta(passe) {
  const quem = await quemAbriu(passe);
  if (!quem) throw new AppError(401, "caixa-fechada", "Entre de novo para ver seus e-mails.");
  return quem;
}
const abrirConteudo = (l) => JSON.parse(decifrarTexto(l.conteudo_cifrado));
/** O começo da mensagem, sem repetir o assunto, que já está em cima. */
export const previa = ({ assunto, texto }) => { const t = texto.replace(/\s+/g, " ").trim(); return (t.startsWith(assunto) ? t.slice(assunto.length).trim() : t).slice(0, PREVIA); };
/** Os vencimentos dos códigos que ainda servem. Código usado, ou trocado por um mais novo, não é mais oferecido. */
const queServem = async (ids) => (await consultar("SELECT vence_em FROM codigos WHERE conta_id IN (:ids) AND usado_em IS NULL AND vence_em > :agora", { ids, agora: agora() })).map((c) => +new Date(c.vence_em));
const linha = (l, c, servem) => ({
  id: l.id, assunto: c.assunto, previa: previa(c), em: l.criado_em, lida: !!l.lida_em,
  codigo: c.codigo, vale: !!c.codigo && servem.some((v) => Math.abs(v - new Date(c.venceEm)) < FOLGA_MS), venceEm: c.codigo ? c.venceEm : null,
});
export async function listar({ ids }) {
  const linhas = await consultar("SELECT id, conteudo_cifrado, lida_em, criado_em FROM caixa_mensagens WHERE conta_id IN (:ids) ORDER BY criado_em DESC, id LIMIT :quantas", { ids, quantas: QUANTAS });
  const servem = await queServem(ids);
  return linhas.map((l) => linha(l, abrirConteudo(l), servem));
}
/** Abrir marca como lida. */
export async function ler({ ids }, id) {
  const [l] = await consultar("UPDATE caixa_mensagens SET lida_em = coalesce(lida_em, :em) WHERE id = :id AND conta_id IN (:ids) RETURNING id, conteudo_cifrado, lida_em, criado_em", { id, ids, em: agora() });
  if (!l) throw naoExiste("Este e-mail não está mais aqui.");
  const c = abrirConteudo(l);
  return { ...linha(l, c, await queServem(ids)), para: c.para, html: c.html, texto: c.texto };
}
