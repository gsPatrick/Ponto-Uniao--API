/** O que o sino da empresa mostra a partir das missões e do dinheiro. Igual a companyNotices(), em lib/company.js do front. */
import { QueryTypes } from "sequelize";
import { regra } from "../../config/regras.js";
import { funcao } from "../../config/funcoes.js";
import { pode, veOLimite } from "../../middlewares/perfil.js";
import { sequelize } from "../../models/index.js";
import { juntas } from "../../utils/em-fila.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { emReais } from "../../utils/moeda.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { horario, missaoEscrita, quando } from "../participacao/missao-textos.service.js";
import { SINO_DIAS } from "./avisos.constants.js";
import { querNoSino } from "./avisos-regras.service.js";
import { ligado, montarCom, tituloCom } from "./avisos-textos.service.js";
import { gastoDoMes } from "../empresa-missoes/numeros-empresa.service.js";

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
  ORDER BY m.inicio_em`, { replacements: { empresa: gestor.empresaId, unidade: gestor.unidadeId, ate: daqui({ minutos: regra.VAGA_VAZIA_H * 60 }), desde: daqui({ dias: -SINO_DIAS }) }, type: QueryTypes.SELECT });

async function dinheiro(gestor, textos, fazer) {
  const escrito = (modelo, dados) => { const { titulo: title, texto: text } = montarCom(modelo, dados, textos); return { title, text }; };
  const mes = mesDe(diaEm(agora())), limiteCentavos = veOLimite(gestor) ? gestor.empresa.limiteCentavos : 0;
  const [gasto, [fatura]] = await fazer([
    () => (limiteCentavos > 0 ? gastoDoMes({ empresaId: gestor.empresaId }, mes) : null),
    () => sequelize.query("SELECT id, competencia, total_centavos FROM faturas WHERE empresa_id = :empresa AND situacao = 'aberta' AND (:unidade::uuid IS NULL OR unidade_id = :unidade::uuid) ORDER BY competencia DESC LIMIT 1", { replacements: { empresa: gestor.empresaId, unidade: gestor.unidadeId }, type: QueryTypes.SELECT }),
  ]);
  const total = gasto ? Math.round((gasto.done + gasto.booked) * 100) : 0, passou = total > limiteCentavos;
  return [
    ...(limiteCentavos > 0 && total > (limiteCentavos * regra.LIMITE_AVISO_PCT) / 100 ? [{ id: `l${mes}${limiteCentavos / 100}${passou}`, kind: "limite", ...escrito(passou ? "sino-limite-passou" : "sino-limite-perto", { valor: emReais(total), limite: emReais(limiteCentavos) }) }] : []),
    ...(fatura ? [{ id: fatura.id, kind: "fatura", ...escrito("sino-fatura", { mes: nomeDoMes(fatura.competencia), valor: emReais(fatura.total_centavos) }) }] : []),
  ];
}
/** `fazer`: `juntas` para a tela, `emFila` para a tarefa que entrega. */
export async function pendenciasEmpresa(gestor, prefs, fazer = juntas) {
  const textos = (await conteudoAtual()).avisos;
  // O sino só leva o que a pessoa pode ver e resolver.
  const [verVagas, verHoras, verDinheiro] = ["publicar", "horas", "dinheiro"].map((x) => pode(gestor, x));
  const [missoes, contas] = await fazer([() => missoesQuePedem(gestor), () => (verDinheiro && querNoSino(prefs, "sino-fatura", "faturas") ? dinheiro(gestor, textos, fazer) : [])]);
  const hoje = agora();
  const onde = (m) => `${funcao(m.funcao).nome}, ${m.unidade}. ${quando(m)}, ${horario(m)}`;
  /** `modelo(m)`: [qual aviso, dados]. Um canal desligado tira a linha do sino. */
  const lista = (escolha, kind, id, quais, modelo, texto = onde) => missoes.filter(quais).flatMap((m) => {
    const [qual, dados] = modelo(m);
    return ligado(qual, textos, "sino") && querNoSino(prefs, qual, escolha) ? [{ id: id(m), kind, title: tituloCom(qual, { missao: missaoEscrita(m), ...dados }, textos), text: texto(m), mission: m.id }] : [];
  });
  const pessoas = (n) => plural(n, "pessoa", "pessoas"), com = (letra) => (m) => `${letra}${m.id}`;
  const livres = (m) => m.vagas - m.gente;
  return [
    ...(verVagas ? lista("vagas", "vagas", com("v"), (m) => m.inicio_em > hoje && livres(m) > 0, (m) => (livres(m) === 1 ? ["sino-falta-uma"] : ["sino-faltam", { pessoas: pessoas(livres(m)) }])) : []),
    ...lista("chegadas", "chegou", (m) => `c${m.id}${m.presentes.length}`, (m) => m.presentes.length && m.fim_em >= hoje,
      (m) => (m.presentes.length === 1 ? ["chegou", { pessoa: nomes(m.presentes) }] : ["sino-chegaram", { pessoas: nomes(m.presentes) }]), (m) => `${funcao(m.funcao).nome}, ${m.unidade}. ${horario(m)}`),
    ...(verHoras ? [
      ...lista("horas", "horas", com("a"), (m) => m.informados, () => ["horarios-informados"]),
      ...lista("horas", "horas", com("s"), (m) => m.sem_entrada && m.fim_em <= hoje, (m) => ["faltou-check-in", { pessoas: pessoas(m.sem_entrada) }]),
      ...lista("horas", "horas", com("h"), (m) => m.conferir, (m) => ["sino-confirmar-horas", { pessoas: pessoas(m.conferir) }]),
    ] : []),
    ...contas,
  ];
}
