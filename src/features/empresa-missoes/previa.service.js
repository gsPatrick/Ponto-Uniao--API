/** A conta antes de publicar. Nada é gravado: quem decide de verdade é a publicação. */
import { Op, QueryTypes } from "sequelize";
import { Missao, sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { oQueFalta } from "../missoes/requisitos.service.js";
import { saldoDe } from "../saldo/saldo-lancar.service.js";
import { conferirCursos } from "./cursos-pedidos.service.js";
import { acharUnidade, erroDosDias, montar } from "./montar.service.js";
import { gastoDoMes } from "./numeros-empresa.service.js";

/** Quem já terminou uma missão aqui e não está bloqueado, com o que decide se pode reservar. Mesmos critérios de `fichaDe`. */
async function conhecidas(empresaId) {
  const linhas = await sequelize.query(`
    SELECT p.conta_id, coalesce(round(avg(p.nota_pessoa), 1), 0)::float8 AS nota, count(*) FILTER (WHERE p.situacao = 'finalizada')::int AS feitas, count(*) FILTER (WHERE p.situacao = 'falta')::int AS faltas,
      (SELECT coalesce(json_agg(c.curso), '[]') FROM cursos_feitos c WHERE c.conta_id = p.conta_id) AS cursos
    FROM participacoes p WHERE p.conta_id IN (SELECT x.conta_id FROM participacoes x JOIN missoes m ON m.id = x.missao_id WHERE m.empresa_id = :empresaId AND x.situacao = 'finalizada')
      AND NOT EXISTS (SELECT 1 FROM relacoes r WHERE r.empresa_id = :empresaId AND r.conta_id = p.conta_id AND r.tipo = 'bloqueado')
    GROUP BY p.conta_id`, { replacements: { empresaId }, type: QueryTypes.SELECT });
  return linhas.map((f) => ({ ...f, conquistas: { confianca: f.nota >= 4.5 && f.feitas >= 10, pontual: f.feitas / Math.max(1, f.feitas + f.faltas) >= 0.95 && f.feitas >= 5 } }));
}
/** Outra missão desta função, nesta unidade, que bate com algum dos horários. Só avisa: a loja pode querer as duas. */
async function igual(unidade, roleId, dias) {
  if (!dias.length) return null;
  const m = await Missao.findOne({ where: { unidadeId: unidade.id, funcao: roleId, canceladaEm: null, [Op.or]: dias.map((d) => ({ inicioEm: { [Op.lt]: d.fimEm }, fimEm: { [Op.gt]: d.inicioEm } })) }, order: [["inicioEm", "ASC"]] });
  return m && { id: m.id, date: m.dia, start: m.inicioMin / 60, hours: m.duracaoMin / 60 };
}
export async function verPrevia(gestor, empresa, dados) {
  await conferirCursos(dados.needs?.trainings);
  const unidade = await acharUnidade(gestor, dados.unit);
  const pronta = montar(dados, unidade);
  const mes = mesDe(diaEm(agora(), unidade.fuso));
  const [twin, gente, gasto, saldo] = await Promise.all([
    igual(unidade, dados.roleId, pronta.dias), conhecidas(empresa.id), gastoDoMes({ empresaId: empresa.id }, mes), empresa.modo === "saldo" ? saldoDe(unidade.id) : null,
  ]);
  const noMes = pronta.porPessoa * dados.seats * pronta.dias.filter((d) => mesDe(d.dia) === mes).length;
  const limite = reais(empresa.limiteCentavos);
  const over = limite && noMes ? Math.max(0, Math.round((gasto.done + gasto.booked + reais(noMes) - limite) * 100) / 100) : 0;
  const pede = { funcao: dados.roleId, exige: pronta.needs };
  return {
    rate: reais(pronta.valorHoraCentavos), value: reais(pronta.porPessoa), total: reais(pronta.total), needs: pronta.needs,
    wallet: saldo === null ? null : reais(saldo), left: saldo === null ? null : reais(saldo - pronta.total),
    limit: limite, over, twin, known: gente.length, fits: gente.filter((f) => oQueFalta(pede, f).pronto).length,
    errors: {
      ...(empresa.situacao === "bloqueada" && { conta: "A conta está bloqueada. Para voltar a publicar, pague as faturas vencidas." }),
      ...(empresa.encerramentoPedidoEm && { conta: "A empresa está sendo encerrada. Para voltar a publicar, desista do encerramento em Conta." }),
      ...(erroDosDias(pronta, unidade) && { horario: erroDosDias(pronta, unidade) }),
      ...(saldo !== null && pronta.total > saldo && { saldo: "O saldo desta unidade não cobre a missão." }),
    },
  };
}
