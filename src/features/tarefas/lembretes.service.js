/** Avisos com hora marcada: confirmar a presença, a missão chegando e a vaga ainda aberta. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { regraSql } from "../../utils/regra-sql.js";
import { agora } from "../../utils/relogio.js";
import { avisar } from "../avisos/avisar.service.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";

const VAGA_ABERTA_H = 24; // igual ao SOON do front
const MISSAO = `m.id, m.funcao, m.dia, m.inicio_min AS "inicioMin", m.duracao_min AS "duracaoMin", m.fuso, m.inicio_em AS "inicioEm"`;
const horas = (n) => `:agora::timestamptz + ${n} * interval '1 hour'`;
/** Só quem ainda não recebeu: a tarefa pode rodar de novo, ou atrasada, sem repetir. */
const buscar = (sql, chave) => sequelize.query(`${sql} AND NOT EXISTS (SELECT 1 FROM eventos e WHERE e.chave = ${chave}) ORDER BY m.inicio_em LIMIT 5000`, { replacements: { agora: agora() }, type: QueryTypes.SELECT });
const emCada = (itens, montar) => cadaUm(itens, (x) => sequelize.transaction((t) => avisar({ missao: x.id, ...montar(x) }, t)));

// A janela é a da reserva: trocar a regra não muda a hora de quem já reservou.
const PRAZO = (regra) => `${regraSql(regra, "p.regra_versao")} * interval '1 hour'`;
export async function pedirPresenca() {
  const lista = await buscar(`SELECT ${MISSAO}, p.id AS participacao, p.conta_id AS conta FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE p.situacao = 'reservada' AND m.cancelada_em IS NULL AND m.inicio_em > :agora AND m.inicio_em <= :agora::timestamptz + ${PRAZO("CONFIRMA_DE_H")} AND m.inicio_em >= :agora::timestamptz + ${PRAZO("CONFIRMA_ATE_H")}`, "'presenca:' || p.id");
  return emCada(lista, (x) => ({ conta: x.conta, tipo: "presenca", titulo: "Confirme sua presença", texto: resumoMissao(x, "Sem isso, o lugar é liberado."), chave: `presenca:${x.participacao}` }));
}

/** O que falta de verdade: a tarefa pode ter atrasado. */
export function faltaTexto(inicio) {
  const min = Math.max(1, Math.round((inicio - agora()) / 6e4)), h = Math.round(min / 60);
  if (min < 55) return `${min} ${min === 1 ? "minuto" : "minutos"}`;
  return `${h} ${h === 1 ? "hora" : "horas"}`;
}
const ANTES = "(CASE c.preferencias->>'antes' WHEN '1' THEN 1 WHEN '12' THEN 12 ELSE 3 END) * interval '1 hour'";
/** Quem reservou já dentro do prazo do lembrete acabou de ver a missão: não precisa dele. */
export async function lembrar() {
  const lista = await buscar(`SELECT ${MISSAO}, p.id AS participacao, p.conta_id AS conta, e.nome AS loja FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN contas c ON c.id = p.conta_id JOIN empresas e ON e.id = m.empresa_id
    WHERE p.situacao IN ('reservada','confirmada') AND m.cancelada_em IS NULL AND m.inicio_em > :agora AND m.inicio_em <= ${horas(12)} AND m.inicio_em - ${ANTES} <= :agora AND p.criado_em < m.inicio_em - ${ANTES}`, "'lembrete:' || p.id");
  return emCada(lista, (x) => ({ conta: x.conta, tipo: "lembrete", titulo: `Sua missão começa em ${faltaTexto(x.inicioEm)}`, texto: `${funcao(x.funcao).nome}, ${x.loja}.`, chave: `lembrete:${x.participacao}` }));
}

/** Falta gente a menos de um dia. Missão publicada em cima da hora não avisa: quem publicou acabou de ver. */
export async function avisarVagas() {
  const lista = await buscar(`SELECT ${MISSAO}, m.empresa_id AS empresa, m.unidade_id AS unidade, u.nome AS "unidadeNome" FROM missoes m JOIN unidades u ON u.id = m.unidade_id
    WHERE m.cancelada_em IS NULL AND m.inicio_em > :agora AND m.inicio_em <= ${horas(VAGA_ABERTA_H)} AND m.criado_em < m.inicio_em - interval '${VAGA_ABERTA_H} hours'
      AND (SELECT count(*) FROM participacoes p WHERE p.missao_id = m.id AND p.situacao NOT IN ('saiu','perdeu')) < m.vagas`, "'vagas:' || m.id");
  return emCada(lista, (x) => ({ empresa: x.empresa, unidade: x.unidade, permissao: "publicar", tipo: "vagas", titulo: "Ainda falta gente", texto: resumoMissao(x, `Unidade ${x.unidadeNome}.`), chave: `vagas:${x.id}` }));
}
