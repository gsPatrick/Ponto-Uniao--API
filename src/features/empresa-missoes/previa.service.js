/** A conta antes de publicar. Nada é gravado: quem decide de verdade é a publicação. */
import { Op, QueryTypes } from "sequelize";
import { veOLimite } from "../../middlewares/perfil.js";
import { Missao, sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { EMPRESA_EM_VERIFICACAO, empresaEmVerificacao } from "../alertas/alertas.service.js";
import { faltaProcuracao } from "../documentos/procuracao.service.js";
import { textoBloqueio } from "../faturas/bloqueio-texto.service.js";
import { pagaAntes } from "../../utils/modo.js";
import { agora } from "../../utils/relogio.js";
import { passaDasSeguidas } from "../../utils/seguidas.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { oQueFalta, selosDe } from "../missoes/requisitos.service.js";
import { CONTAM_SEGUIDAS } from "../missoes/seguidas-unidade.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { parteQueCobre, partesDoSaldo } from "../saldo/saldo-lancar.service.js";
import { conferirCursos } from "./cursos-pedidos.service.js";
import { conferirForma } from "./forma-da-missao.service.js";
import { acharUnidade, erroDosDias, montar } from "./montar.service.js";
import { gastoDoMes } from "./numeros-empresa.service.js";
import { faixaNaTela } from "./valor-da-hora.service.js";

/** Quem já terminou uma missão aqui e não está bloqueado, com o que decide se pode reservar. Mesmos critérios de `fichaDe`. */
async function conhecidas(empresaId) {
  const linhas = await sequelize.query(`
    SELECT p.conta_id, coalesce(round(avg(p.nota_pessoa), 1), 0)::float8 AS nota, count(*) FILTER (WHERE p.situacao = 'finalizada')::int AS feitas, count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas,
      (SELECT coalesce(json_agg(c.curso), '[]') FROM cursos_feitos c WHERE c.conta_id = p.conta_id) AS cursos
    FROM participacoes p WHERE p.conta_id IN (SELECT x.conta_id FROM participacoes x JOIN missoes m ON m.id = x.missao_id WHERE m.empresa_id = :empresaId AND x.situacao = 'finalizada')
      AND NOT EXISTS (SELECT 1 FROM relacoes r WHERE r.empresa_id = :empresaId AND r.conta_id = p.conta_id AND r.tipo = 'bloqueado')
    GROUP BY p.conta_id`, { replacements: { empresaId }, type: QueryTypes.SELECT });
  return linhas.map((f) => ({ ...f, conquistas: selosDe(f) }));
}
/** Outra missão desta função, nesta unidade, que bate com algum dos horários. Só avisa: a loja pode querer as duas. */
async function igual(unidade, roleId, dias) {
  if (!dias.length) return null;
  const m = await Missao.findOne({ where: { unidadeId: unidade.id, funcao: roleId, canceladaEm: null, [Op.or]: dias.map((d) => ({ inicioEm: { [Op.lt]: d.fimEm }, fimEm: { [Op.gt]: d.inicioEm } })) }, order: [["inicioEm", "ASC"]] });
  return m && { id: m.id, date: m.dia, start: m.inicioMin / 60, hours: m.duracaoMin / 60 };
}
/** Quem está no limite de missões seguidas nesta unidade (ou nesta empresa, se a regra for essa), e não pode reservar em nenhum dos dias. Nunca olha o que a pessoa faz em outra empresa. */
async function noLimite(gente, unidade, { dias, inicioMin, duracaoMin }, regras) {
  const { SEGUIDAS_MAX, SEGUIDAS_PAUSA_DIAS, SEGUIDAS_ESCOPO } = regras, naEmpresa = SEGUIDAS_ESCOPO === "empresa";
  if (!SEGUIDAS_MAX || !gente.length || !dias.length) return new Set(); // 0 desliga o limite
  const alcance = (SEGUIDAS_MAX + 1) * (SEGUIDAS_PAUSA_DIAS + 2);
  const linhas = await sequelize.query(`SELECT p.conta_id, m.dia::text AS dia, m.inicio_min AS "inicioMin", m.duracao_min AS "duracaoMin" FROM participacoes p JOIN missoes m ON m.id = p.missao_id
    WHERE ${naEmpresa ? "m.empresa_id" : "m.unidade_id"} = $onde AND m.cancelada_em IS NULL AND p.conta_id = ANY($gente::uuid[]) AND p.situacao = ANY($contam::text[]) AND m.dia BETWEEN $de::date - $alcance::int AND $ate::date + $alcance::int`,
  { bind: { onde: naEmpresa ? unidade.empresaId : unidade.id, gente: gente.map((g) => g.conta_id), contam: CONTAM_SEGUIDAS, de: dias.map((d) => d.dia).sort()[0], ate: dias.map((d) => d.dia).sort().at(-1), alcance }, type: QueryTypes.SELECT });
  const porPessoa = Map.groupBy(linhas, (l) => l.conta_id);
  const cheia = (feitas) => dias.every(({ dia }) => passaDasSeguidas(feitas, { dia, inicioMin, duracaoMin }, { max: SEGUIDAS_MAX, pausaDias: SEGUIDAS_PAUSA_DIAS }));
  return new Set([...porPessoa].filter(([, feitas]) => cheia(feitas)).map(([id]) => id));
}
export async function verPrevia(gestor, empresa, dados) {
  await conferirCursos(dados.needs?.trainings);
  const unidade = await acharUnidade(gestor, dados.unit);
  const { versao, valores } = await regrasAgora();
  conferirForma(dados, valores);
  const pronta = montar(dados, unidade, valores);
  const mes = mesDe(diaEm(agora(), unidade.fuso));
  const [twin, gente, gasto, partes, emVerificacao, procuracao] = await Promise.all([
    igual(unidade, dados.roleId, pronta.dias), conhecidas(empresa.id), gastoDoMes({ empresaId: empresa.id }, mes), pagaAntes(empresa, valores) ? partesDoSaldo(unidade.id) : null, empresaEmVerificacao(empresa.id), faltaProcuracao(gestor),
  ]);
  const saldo = partes && partes.manual + partes.automatico, semSaldo = partes && parteQueCobre(partes, pronta.total).falta;
  const noMes = pronta.custoPorPessoa * dados.seats * pronta.dias.filter((d) => mesDe(d.dia) === mes).length;
  const limite = reais(empresa.limiteCentavos);
  const over = limite && noMes ? Math.max(0, Math.round((gasto.done + gasto.booked + reais(noMes) - limite) * 100) / 100) : 0;
  const atendem = gente.filter((f) => oQueFalta({ funcao: dados.roleId, exige: pronta.needs, regraVersao: versao }, f).pronto);
  const parados = await noLimite(atendem, unidade, pronta, pronta.regras);
  return {
    ruleVersion: versao, bookAhead: pronta.regras.RESERVA_DIAS, pay: faixaNaTela(pronta.valor),
    rate: reais(pronta.valorHoraCentavos), value: reais(pronta.porPessoa), people: reais(pronta.pessoas), taxa: pronta.taxaPct, fee: reais(pronta.taxa), total: reais(pronta.total), needs: pronta.needs,
    wallet: saldo === null ? null : reais(saldo), left: saldo === null ? null : reais(saldo - pronta.total),
    // Quem não vê o limite só sabe se passa. O valor do limite e o que falta para ele diriam o gasto da empresa.
    passaDoLimite: over > 0, ...(veOLimite(gestor) && { limit: limite, over }), twin, known: gente.length, fits: atendem.length - parados.size, resting: parados.size,
    errors: {
      ...(procuracao && { conta: procuracao.texto }),
      ...(emVerificacao && { conta: EMPRESA_EM_VERIFICACAO }), // o bloqueio e o encerramento, logo abaixo, falam mais alto
      ...(empresa.situacao === "bloqueada" && { conta: (await textoBloqueio(empresa)).texto }),
      ...(empresa.encerramentoPedidoEm && { conta: "A empresa está sendo encerrada. Para voltar a publicar, desista do encerramento em Conta." }),
      ...(erroDosDias(pronta, unidade) && { horario: erroDosDias(pronta, unidade) }),
      ...(pronta.valor.recusa && { valor: pronta.valor.erro }),
      ...(semSaldo && { saldo: semSaldo }),
    },
  };
}
