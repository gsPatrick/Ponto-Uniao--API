/** Depois do fim: quem ficou sem registro, a sobra do saldo e as horas que ninguém conferiu. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { cadaUm, emLotes } from "../../utils/cada-um.js";
import { minutosTrabalhados } from "../../utils/horas.js";
import { regraSql } from "../../utils/regra-sql.js";
import { agora } from "../../utils/relogio.js";
import { custoDe } from "../../utils/taxa.js";
import { avisar, avisarVarios } from "../avisos/avisar.service.js";
import { missaoEscrita } from "../participacao/missao-textos.service.js";
import { comMissao, dentro, devolver, fechar } from "../participacao/participacao.service.js";

const RECUPERA_DIAS = 7; // [EX] a API ficou desligada: avisa o que ainda dá para resolver
const buscar = (sql, mais) => sequelize.query(sql, { replacements: { agora: agora(), ...mais }, type: QueryTypes.SELECT });
// Até quando o check-out ainda vale, pela regra da missão.
const FIM = `m.fim_em + (CASE WHEN p.extra_estado = 'aceita' THEN p.extra_min ELSE 0 END + ${regraSql("SAIDA_ATE_MIN", "m.regra_versao", "m.funcao")}) * interval '1 minute'`;
const plural = (n) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;

/** Falta o check-in ou o check-out: a pessoa informa os horários, e a loja confere. A situação só muda quando alguém responde. */
export async function avisarFim() {
  const linhas = await buscar(`SELECT m.id, m.funcao, m.dia, m.inicio_min AS "inicioMin", m.duracao_min AS "duracaoMin", m.fuso, m.empresa_id AS empresa, m.unidade_id AS unidade,
      p.id AS participacao, p.conta_id AS conta, (p.situacao = 'presente' AND NOT p.manual) AS saida
    FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE p.situacao IN ('presente','reservada','confirmada') AND m.cancelada_em IS NULL AND m.fim_em > :agora::timestamptz - interval '${RECUPERA_DIAS} days' AND ${FIM} <= :agora
      AND NOT EXISTS (SELECT 1 FROM eventos e WHERE e.chave = 'fim:' || p.id)`);
  return cadaUm(Map.groupBy(linhas, (l) => l.id).values(), (gente) => sequelize.transaction(async (transaction) => {
    const [m] = gente, semSaida = gente.filter((g) => g.saida).length, semEntrada = gente.length - semSaida;
    await avisarVarios(gente.map((g) => ({ conta: g.conta, modelo: g.saida ? "sem-check-out" : "sem-check-in", dados: { missao: missaoEscrita(g) }, missao: m.id, chave: `fim:${g.participacao}` })), transaction);
    const modelo = semEntrada && semSaida ? "faltaram-os-dois" : semEntrada ? "faltou-check-in" : "faltou-check-out";
    // A chave leva quem faltou: se alguém terminar depois, com hora extra, a loja também fica sabendo.
    await avisar({ empresa: m.empresa, unidade: m.unidade, permissao: "horas", modelo, dados: { missao: missaoEscrita(m), pessoas: plural(semEntrada || semSaida), saidas: semSaida }, missao: m.id, chave: `fim-loja:${m.participacao}` }, transaction);
  }), { segundos: 20 });
}

/** Missão paga antes: o lugar que ninguém ocupou volta para o saldo da unidade. */
export async function devolverSobras() {
  // A mais antiga primeiro. A hora vai como texto: o JavaScript perde os microssegundos, e a mesma missão voltaria no lote seguinte.
  const missoes = (ultima, lote) => buscar(`SELECT m.id, m.fim_em::text AS fim FROM missoes m WHERE m.paga_antes AND m.sobra_em IS NULL AND m.cancelada_em IS NULL AND m.fim_em < :agora
    AND NOT EXISTS (SELECT 1 FROM participacoes p WHERE p.missao_id = m.id AND p.situacao = 'reservada') ${ultima ? "AND (m.fim_em, m.id) > (CAST(:fim AS timestamptz), CAST(:id AS uuid))" : ""}
    ORDER BY m.fim_em, m.id LIMIT :lote`, { ...ultima, lote });
  return emLotes(missoes, ({ id }) => comMissao(id, async (m, transaction) => {
    if (m.sobraEm || m.canceladaEm) return;
    const vazios = m.vagas - dentro(m).length;
    if (vazios > 0) await devolver(m, vazios * custoDe(m, m.duracaoMin), "Lugares não ocupados", { chave: `sobra:${m.id}` }, transaction);
    await m.update({ sobraEm: agora() }, { transaction });
  }));
}

/** "Confirmar horas sozinho": ninguém conferiu no prazo que a empresa escolheu, vale o que o check-in e o check-out registraram. */
export async function confirmarSozinho() {
  const PRAZO = "greatest(m.fim_em, coalesce(p.saida_em, m.fim_em)) + e.auto_horas::int * interval '1 hour'";
  const lista = (ultima, lote) => buscar(`SELECT m.id, p.id AS participacao FROM empresas e JOIN missoes m ON m.empresa_id = e.id JOIN participacoes p ON p.missao_id = m.id
    WHERE p.situacao = 'finalizada' AND p.horas_ok_em IS NULL AND m.cancelada_em IS NULL AND CASE WHEN e.auto_horas = 'nunca' THEN false ELSE ${PRAZO} <= :agora END ${ultima ? "AND p.id > CAST(:participacao AS uuid)" : ""}
    ORDER BY p.id LIMIT :lote`, { ...ultima, lote });
  return emLotes(lista, ({ id, participacao }) => comMissao(id, async (m, transaction) => {
    const p = m.participacoes.find((x) => x.id === participacao);
    if (p?.situacao !== "finalizada" || p.horasOkEm || m.empresa.autoHoras === "nunca") return;
    await fechar(m, p, minutosTrabalhados(m, p), { acao: "horas.sozinho" }, transaction);
    await avisar({ conta: p.contaId, modelo: "horas-sozinhas", dados: { missao: missaoEscrita(m) }, missao: m.id, chave: `horas-sozinho:${p.id}` }, transaction);
  }));
}
