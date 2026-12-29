/** O que a equipe fez: quem, quando, de onde e em quem. Só ações de contas da equipe, da mais nova à mais velha. */
import { QueryTypes } from "sequelize";
import { ACOES_DA_EQUIPE } from "../../config/acoes-da-equipe.js";
import { sequelize } from "../../models/index.js";
import { contem, palavras, semAcento, semAcentoSql } from "../../utils/busca.js";
import { reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";

/** Grupo da tela: o começo do nome da ação. "pix." pega pix.ver-chave, pix.trocar.equipe... */
export const GRUPOS = Object.freeze({
  dinheiro: ["pix.", "recarga.", "saldo.", "retido.", "contestacao.", "fatura.", "gateway.", "ganho.", "relatorio."], cadastros: ["cadastro."], contas: ["conta.", "revisao.", "empresa.", "acesso.", "equipe.", "contato."],
  documentos: ["documento.", "carteira.", "arquivo."], suspeitas: ["alerta."], missoes: ["missao.", "caso.", "horas.", "negada.", "suspensao.", "falta.", "reserva.", "nota."],
  turmas: ["turma.", "curso."], pedidos: ["pedido.", "anexo.", "camiseta.", "dica."], comunidade: ["comunidade."], regras: ["regras.", "armazenamento.", "conteudo."],
});
const DIA = "(a.em AT TIME ZONE 'America/Sao_Paulo')::date";
/** De quem se fala: a pessoa ou a empresa pelo próprio id, pelo detalhe, ou pelo Pix, recarga, missão, caso, pedido ou turma do alvo. */
const UID = (campo) => `CASE WHEN ${campo} ~ '^[0-9a-f-]{36}$' THEN (${campo})::uuid END`;
const NOME = `coalesce((SELECT nome FROM autonomos WHERE conta_id = coalesce(l.pessoa, l.uid)), (SELECT nome FROM empresas WHERE id = coalesce(l.empresa, l.uid)), (SELECT e.nome FROM gestores g JOIN empresas e ON e.id = g.empresa_id WHERE g.conta_id = l.uid LIMIT 1),
  (SELECT n.nome FROM repasses r JOIN autonomos n ON n.conta_id = r.conta_id WHERE r.id = l.uid), (SELECT e.nome FROM cobrancas x JOIN empresas e ON e.id = x.empresa_id WHERE x.id = l.uid), (SELECT e.nome FROM faturas x JOIN empresas e ON e.id = x.empresa_id WHERE x.id = l.uid),
  (SELECT n.nome FROM participacoes x JOIN autonomos n ON n.conta_id = x.conta_id WHERE x.id = l.uid), (SELECT e.nome FROM missoes x JOIN empresas e ON e.id = x.empresa_id WHERE x.id = l.uid), (SELECT coalesce(n.nome, g.nome) FROM pedidos x LEFT JOIN autonomos n ON n.conta_id = x.conta_id LEFT JOIN gestores g ON g.conta_id = x.conta_id WHERE x.id = l.uid LIMIT 1),
  (SELECT nome FROM turmas WHERE id = l.uid), (SELECT n.nome FROM retencoes x JOIN ganhos g ON g.id = x.ganho_id JOIN autonomos n ON n.conta_id = g.conta_id WHERE x.id = l.uid),
  (SELECT coalesce(n.nome, e.nome) FROM contestacoes x LEFT JOIN autonomos n ON n.conta_id = x.conta_id LEFT JOIN empresas e ON e.id = x.empresa_id WHERE x.id = l.uid), (SELECT coalesce(n.nome, e.nome) FROM documentos x LEFT JOIN autonomos n ON n.conta_id = x.conta_id LEFT JOIN gestores g ON g.conta_id = x.conta_id LEFT JOIN empresas e ON e.id = g.empresa_id WHERE x.id = l.uid LIMIT 1),
  (SELECT coalesce(n.nome, e.nome) FROM alertas x LEFT JOIN autonomos n ON n.conta_id = x.conta_id LEFT JOIN empresas e ON e.id = x.empresa_id WHERE x.id = l.uid), (SELECT n.nome FROM carteiras x JOIN autonomos n ON n.conta_id = x.conta_id WHERE x.id = l.uid),
  (SELECT n.nome FROM camisetas x JOIN autonomos n ON n.conta_id = x.conta_id WHERE x.id = l.uid), (SELECT n.nome FROM dicas x JOIN autonomos n ON n.conta_id = x.conta_id WHERE x.id = l.uid), (SELECT n.nome FROM suspensoes x JOIN autonomos n ON n.conta_id = x.conta_id WHERE x.id = l.uid), '')`;
/** Quanto dinheiro a ação moveu, em reais, com o mesmo nome para todas. Cada ação guarda o dela com um nome diferente. Nulo: não é de dinheiro. */
const valorDe = ({ acao, detalhe: d }) => { const v = { "recarga.confirmar": d?.recebido, "contestacao.aceitar": d?.credito, "retido.descontar": d?.desconto, "retido.liberar": d?.antes, "pix.devolvido": d?.voltou ?? d?.centavos }[acao] ?? d?.centavos; return typeof v === "number" ? reais(v) : null; };
const FRASES = Object.entries(ACOES_DA_EQUIPE).map(([acao, frase]) => [acao, semAcento(frase)]);
/** Quem já fez alguma coisa no painel, para o filtro "Quem fez". `nome`: o que a pessoa escreveu em Configurações. */
export async function quemFez() {
  const itens = await sequelize.query(`SELECT c.id, c.email, coalesce(c.preferencias->>'nome', '') AS nome FROM contas c WHERE c.tipo = 'equipe' AND EXISTS (SELECT 1 FROM auditoria a WHERE a.conta_id = c.id) ORDER BY c.email, c.id`, { type: QueryTypes.SELECT });
  return { itens };
}
/** `frase`: o que a pessoa lê no lugar do nome da ação. A busca procura nela também: "confirmou recarga" acha recarga.confirmar. */
export async function registro({ grupo, alvo, quem, de, ate, busca, limite, cursor }) {
  const valores = { alvo, quem, de, ate, limite, cursor };
  const onde = ["a.conta_id IN (SELECT id FROM contas WHERE tipo = 'equipe')", alvo && "(a.alvo = :alvo OR a.detalhe->>'conta' = :alvo OR a.detalhe->>'empresa' = :alvo)", quem && "a.conta_id = :quem", de && `${DIA} >= :de`, ate && `${DIA} <= :ate`,
    grupo && `(${GRUPOS[grupo].map((p) => `a.acao LIKE '${p}%'`).join(" OR ")})`].filter(Boolean);
  palavras(busca).forEach((p, i) => { valores[`p${i}`] = contem(p); valores[`f${i}`] = [...FRASES.filter(([, frase]) => frase.includes(p)).map(([acao]) => acao), ""]; onde.push(`(a.acao IN (:f${i}) OR ${semAcentoSql("a.acao")} LIKE :p${i} OR ${semAcentoSql("a.detalhe::text")} LIKE :p${i} OR EXISTS (SELECT 1 FROM autonomos n WHERE n.conta_id::text = a.alvo AND ${semAcentoSql("n.nome")} LIKE :p${i}) OR EXISTS (SELECT 1 FROM empresas n WHERE n.id::text = a.alvo AND ${semAcentoSql("n.nome")} LIKE :p${i}))`); });
  const consultar = (sql) => sequelize.query(sql, { replacements: valores, type: QueryTypes.SELECT }), DE = `FROM auditoria a WHERE ${onde.join(" AND ")}`;
  const [linhas, [{ total }]] = await Promise.all([
    consultar(`SELECT l.*, c.email, coalesce(c.preferencias->>'nome', '') AS quem_nome, ${NOME} AS nome FROM (SELECT a.*, ${UID("a.alvo")} AS uid, ${UID("coalesce(a.detalhe->>'pessoa', a.detalhe->>'conta')")} AS pessoa, ${UID("a.detalhe->>'empresa'")} AS empresa ${DE} ORDER BY a.id DESC LIMIT :limite OFFSET :cursor) l JOIN contas c ON c.id = l.conta_id ORDER BY l.id DESC`),
    consultar(`SELECT count(*)::int AS total ${DE}`),
  ]);
  return emPartes(linhas.map((l) => ({ id: String(l.id), acao: l.acao, frase: ACOES_DA_EQUIPE[l.acao] ?? "", quem: { id: l.conta_id, email: l.email, nome: l.quem_nome }, alvo: l.alvo, nome: l.nome, valor: valorDe(l), detalhe: l.detalhe, ip: l.ip, em: l.em })), total, { limite, cursor });
}
