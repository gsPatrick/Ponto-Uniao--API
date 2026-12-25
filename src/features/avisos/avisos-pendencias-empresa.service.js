/** O que o sino da empresa mostra a partir das missões e do dinheiro. Igual a companyNotices(), em lib/company.js do front. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { pode } from "../../middlewares/perfil.js";
import { sequelize } from "../../models/index.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { emReais } from "../../utils/moeda.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { horario, quando } from "../participacao/missao-textos.service.js";
import { SINO_DIAS } from "./avisos.constants.js";
import { gastoDoMes } from "../empresa-missoes/numeros-empresa.service.js";

const PERTO_DO_INICIO_H = 24, PERTO_DO_LIMITE = 0.8;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const nomes = (lista) => lista.map((n) => n.split(" ")[0]).join(", ").replace(/, ([^,]*)$/, " e $1");

/** Uma linha por missão, já contada: a loja pode ter centenas. */
const missoesQuePedem = (gestor) => sequelize.query(`SELECT m.id, m.funcao, m.dia, m.inicio_min AS "inicioMin", m.duracao_min AS "duracaoMin", m.fuso, m.vagas, m.inicio_em, m.fim_em, u.nome AS unidade, g.*
  FROM missoes m JOIN unidades u ON u.id = m.unidade_id
  CROSS JOIN LATERAL (SELECT count(p.id)::int AS gente, count(*) FILTER (WHERE p.situacao = 'analise' AND p.acerto->>'stage' = 'loja')::int AS informados,
      count(*) FILTER (WHERE p.situacao IN ('reservada','confirmada'))::int AS sem_entrada, count(*) FILTER (WHERE p.situacao = 'finalizada' AND p.horas_ok_em IS NULL)::int AS conferir,
      coalesce(array_agg(a.nome ORDER BY p.entrada_em) FILTER (WHERE p.situacao = 'presente'), '{}') AS presentes
    FROM participacoes p LEFT JOIN autonomos a ON a.conta_id = p.conta_id WHERE p.missao_id = m.id AND p.situacao NOT IN ('saiu','perdeu')) g
  WHERE m.empresa_id = :empresa AND (:unidade::uuid IS NULL OR m.unidade_id = :unidade::uuid) AND m.cancelada_em IS NULL AND m.inicio_em < :ate
    AND (m.fim_em > :desde OR g.informados > 0 OR g.sem_entrada > 0 OR g.conferir > 0)
  ORDER BY m.inicio_em`, { replacements: { empresa: gestor.empresaId, unidade: gestor.unidadeId, ate: daqui({ minutos: PERTO_DO_INICIO_H * 60 }), desde: daqui({ dias: -SINO_DIAS }) }, type: QueryTypes.SELECT });

async function dinheiro(gestor) {
  const mes = mesDe(diaEm(agora())), { limiteCentavos } = gestor.empresa;
  const [gasto, [fatura]] = await Promise.all([
    limiteCentavos > 0 ? gastoDoMes({ empresaId: gestor.empresaId, unidadeId: gestor.unidadeId }, mes) : null,
    sequelize.query("SELECT id, competencia, total_centavos FROM faturas WHERE empresa_id = :empresa AND situacao = 'aberta' AND (:unidade::uuid IS NULL OR unidade_id = :unidade::uuid) ORDER BY competencia DESC LIMIT 1", { replacements: { empresa: gestor.empresaId, unidade: gestor.unidadeId }, type: QueryTypes.SELECT }),
  ]);
  const total = gasto ? Math.round((gasto.done + gasto.booked) * 100) : 0, passou = total > limiteCentavos;
  return [
    ...(limiteCentavos > 0 && total > limiteCentavos * PERTO_DO_LIMITE ? [{ id: `l${mes}${limiteCentavos / 100}${passou}`, kind: "limite", title: passou ? "Limite do mês passou" : "Perto do limite do mês", text: `${emReais(total)} de ${emReais(limiteCentavos)}, com as reservas.` }] : []),
    ...(fatura ? [{ id: fatura.id, kind: "fatura", title: "Fatura em aberto", text: `${nomeDoMes(fatura.competencia)}, ${emReais(fatura.total_centavos)}.` }] : []),
  ];
}
export async function pendenciasEmpresa(gestor, prefs) {
  // O sino só leva o que a pessoa pode ver e resolver.
  const [verVagas, verHoras, verDinheiro] = [prefs.vagas && pode(gestor, "publicar"), prefs.horas && pode(gestor, "horas"), prefs.faturas && pode(gestor, "dinheiro")];
  const [missoes, contas] = await Promise.all([missoesQuePedem(gestor), verDinheiro ? dinheiro(gestor) : []]);
  const hoje = agora();
  const onde = (m) => `${funcao(m.funcao).nome}, ${m.unidade}. ${quando(m)}, ${horario(m)}`;
  const lista = (kind, letra, quais, titulo) => missoes.filter(quais).map((m) => ({ id: `${letra}${m.id}`, kind, title: titulo(m), text: onde(m), mission: m.id }));
  const livres = (m) => m.vagas - m.gente;
  return [
    ...(verVagas ? lista("vagas", "v", (m) => m.inicio_em > hoje && livres(m) > 0, (m) => `${livres(m) === 1 ? "Falta" : "Faltam"} ${plural(livres(m), "pessoa", "pessoas")}`) : []),
    ...(prefs.chegadas ? missoes.filter((m) => m.presentes.length && m.fim_em >= hoje).map((m) => ({ id: `c${m.id}${m.presentes.length}`, kind: "chegou", title: `${nomes(m.presentes)} ${m.presentes.length === 1 ? "chegou" : "chegaram"}`, text: `${funcao(m.funcao).nome}, ${m.unidade}. ${horario(m)}`, mission: m.id })) : []),
    ...(verHoras ? [
      ...lista("horas", "a", (m) => m.informados, () => "Confira os horários informados"),
      ...lista("horas", "s", (m) => m.sem_entrada && m.fim_em <= hoje, (m) => `${plural(m.sem_entrada, "pessoa", "pessoas")} sem check-in`),
      ...lista("horas", "h", (m) => m.conferir, (m) => `Confirme as horas de ${plural(m.conferir, "pessoa", "pessoas")}`),
    ] : []),
    ...contas,
  ];
}
