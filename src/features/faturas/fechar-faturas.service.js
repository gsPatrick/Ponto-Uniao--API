/** Dia 1: junta as horas confirmadas até o fim do mês em uma fatura por empresa, ou por unidade. Rodar de novo não cobra de novo. */
import { Empresa, Fatura, FaturaItem, Unidade, sequelize } from "../../models/index.js";
import { diaPorExtenso, mesMais, nomeDoMes, vencimentoDe } from "../../utils/calendario.js";
import { log } from "../../utils/log.js";
import { emReais } from "../../utils/moeda.js";
import { agora, daqui } from "../../utils/relogio.js";
import { taxaDe } from "../../utils/taxa.js";
import { diaEm, instante, mesDe, somarDias } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";
import { creditosPendentes, porCredito } from "./creditos.service.js";
import { consulta } from "./faturas-lista.service.js";
import { tentarEmail } from "../emails/emails.service.js";
import { regrasAgora } from "../regras/regras.service.js";

/** Missão paga com saldo já foi cobrada ao publicar. Hora confirmada depois do corte espera a próxima fatura. */
const COBRAR = `FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.situacao = 'finalizada' AND p.horas_ok_em < :corte AND p.valor_centavos > 0 AND NOT m.paga_antes AND m.dia < :primeiro
  AND NOT EXISTS (SELECT 1 FROM fatura_itens i WHERE i.participacao_id = p.id)`;

async function fecharEmpresa(empresaId, { competencia, corte, primeiro }) {
  return sequelize.transaction(async (transaction) => {
    const empresa = await Empresa.findByPk(empresaId, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
    const linhas = await consulta(`SELECT p.id, p.missao_id AS missao, m.unidade_id AS unidade, p.valor_centavos::bigint AS centavos, m.taxa_pct AS taxa, round(p.valor_centavos * 60.0 / m.valor_hora_centavos)::int AS minutos ${COBRAR} AND m.empresa_id = :empresaId ORDER BY m.inicio_em, p.id`, { empresaId, corte, primeiro }, transaction);
    const creditos = await creditosPendentes(empresaId, transaction);
    const grupos = Map.groupBy(linhas, (l) => (empresa.separar ? l.unidade : null));
    const nomes = new Map((await Unidade.findAll({ where: { empresaId }, attributes: ["id", "nome"], transaction })).map((u) => [u.id, u.nome]));
    const novas = [], regra = await regrasAgora(transaction);
    for (const [unidadeId, itens] of grupos) {
      if (await Fatura.count({ where: { empresaId, competencia, unidadeId }, transaction })) continue;
      const bruto = itens.reduce((t, i) => t + i.centavos, 0);
      const taxa = itens.reduce((t, i) => t + taxaDe(i.centavos, i.taxa), 0); // a taxa de cada missão, como na publicação
      let total = bruto + taxa;
      const usados = creditos.filter((c) => !c.usado && (!unidadeId || c.unidade === unidadeId)).filter((c) => { if (c.centavos > total) return false; total -= c.centavos; c.usado = true; return true; });
      const dela = [...new Set([unidadeId, ...itens.map((i) => i.unidade), ...usados.map((c) => c.unidade)].filter((id) => nomes.has(id)))];
      const pagador = { nome: empresa.nome, razao: empresa.razao, cnpj: empresa.cnpj, pedido: empresa.pedido, unidades: Object.fromEntries(dela.map((id) => [id, nomes.get(id)])) };
      const f = await Fatura.create({ empresaId, pagador, unidadeId, competencia, vencimento: vencimentoDe(competencia, regra.valores.FATURA_VENCE_DIA), regraVersao: regra.versao, fechadaEm: agora(), totalCentavos: total, taxaCentavos: taxa, situacao: total ? "aberta" : "paga", ...(!total && { pagaEm: agora(), metodo: "credito" }) }, { transaction });
      await FaturaItem.bulkCreate([...itens.map((i) => ({ faturaId: f.id, participacaoId: i.id, missaoId: i.missao, minutos: i.minutos, centavos: i.centavos, texto: "" })), ...usados.map((c) => porCredito(c, f.id))], { transaction });
      await avisar({ empresa: empresaId, unidade: unidadeId, permissao: "dinheiro", modelo: "fatura-fechou", dados: { mes: nomeDoMes(competencia) }, chave: `fatura-fechou:${f.id}` }, transaction);
      novas.push(f);
    }
    return { empresa, novas };
  });
}
async function avisarPorEmail(empresa, competencia, novas) {
  const total = novas.reduce((t, f) => t + Number(f.totalCentavos), 0);
  const unidades = novas.some((f) => f.unidadeId) ? new Map((await Unidade.findAll({ where: { id: novas.map((f) => f.unidadeId).filter(Boolean) }, attributes: ["id", "nome"] })).map((u) => [u.id, u.nome])) : new Map();
  const faturas = unidades.size ? novas.map((f) => ({ unidade: unidades.get(f.unidadeId) ?? "Sem unidade", valor: emReais(f.totalCentavos) })).sort((x, y) => x.unidade.localeCompare(y.unidade, "pt-BR", { numeric: true })) : [];
  await tentarEmail(empresa.emailFatura, "fatura-fechada", { area: "empresa", empresa: empresa.nome, mes: nomeDoMes(competencia).toLowerCase(), total: total ? emReais(total) : "", vencimento: diaPorExtenso(novas[0].vencimento), faturas });
}
/** Empresa que pediu para encerrar não espera o dia 1: tudo o que já foi confirmado entra agora. */
export async function fecharUltima(empresaId) {
  const hoje = diaEm(agora());
  const competencia = mesDe(hoje);
  const { empresa, novas } = await fecharEmpresa(empresaId, { competencia, corte: daqui({ segundos: 1 }), primeiro: somarDias(hoje, 1) });
  if (novas.length) await avisarPorEmail(empresa, competencia, novas);
}
export async function fecharFaturas() {
  const mes = mesDe(diaEm(agora()));
  const prazo = { competencia: mesMais(mes, -1), primeiro: `${mes}-01`, corte: instante(`${mes}-01`, 0) };
  const placar = { competencia: prazo.competencia, faturas: 0, falhas: 0 };
  for (const { id } of await consulta(`SELECT DISTINCT m.empresa_id AS id ${COBRAR}`, prazo)) {
    try {
      const { empresa, novas } = await fecharEmpresa(id, prazo);
      placar.faturas += novas.length;
      if (novas.length) await avisarPorEmail(empresa, prazo.competencia, novas);
    } catch (e) { placar.falhas += 1; log.error({ empresa: id, motivo: e.message }, "fatura não fechou"); }
  }
  return placar;
}
