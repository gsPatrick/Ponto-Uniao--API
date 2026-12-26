/** Os papéis que o sistema emite: pagamentos, faturas e termos. Os números vão prontos; a tela desenha a folha. */
import { QueryTypes } from "sequelize";
import { legalFor } from "../../config/conteudo/legal-meta.js";
import { pode } from "../../middlewares/perfil.js";
import { sequelize } from "../../models/index.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { gastoDoMes } from "../empresa-missoes/numeros-empresa.service.js";
import { MES_DO_PIX } from "../ganhos/ganhos-base.service.js";
import { exigirResponsavel, responde } from "../suporte/quem.service.js";
import { aceitesDe } from "../termos/termos.service.js";
import { enviados } from "./documentos.service.js";

const COMPROVANTES = 3;
const consultar = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
/** Extrato, informe de cada ano, mês a mês, e os últimos comprovantes. */
async function pagamentos(contaId) {
  const [meses, ultimos] = await Promise.all([
    consultar(`SELECT ${MES_DO_PIX} AS mes, count(*)::int AS pix, sum(r.centavos)::bigint AS centavos FROM repasses r WHERE r.conta_id = :contaId AND r.situacao = 'pago' GROUP BY 1 ORDER BY 1 DESC`, { contaId }),
    consultar(`SELECT r.id, r.dia, r.tipo, r.centavos, r.taxa_centavos AS taxa, r.chave_mascarada AS chave, r.id_externo AS banco, r.fim_a_fim AS fim, (SELECT count(*)::int FROM ganhos g WHERE g.repasse_id = r.id) AS missoes
      FROM repasses r WHERE r.conta_id = :contaId AND r.situacao = 'pago' ORDER BY r.dia DESC, r.criado_em DESC LIMIT ${COMPROVANTES}`, { contaId }),
  ]);
  const soma = (lista) => reais(lista.reduce((t, m) => t + m.centavos, 0));
  const anos = [...new Set(meses.map((m) => m.mes.slice(0, 4)))];
  return {
    extrato: { pix: meses.reduce((t, m) => t + m.pix, 0), total: soma(meses) },
    informes: anos.map((ano) => { const dele = meses.filter((m) => m.mes.startsWith(ano)); return { ano, total: soma(dele), meses: dele.map((m) => ({ mes: m.mes, nome: nomeDoMes(m.mes), valor: reais(m.centavos) })) }; }),
    comprovantes: ultimos.map((r) => ({ id: r.id, date: r.dia, early: r.tipo === "antecipado", total: reais(r.centavos), fee: reais(r.taxa), missoes: r.missoes, chave: r.chave, idBanco: r.banco, fimAFim: r.fim ?? null })),
  };
}
async function faturas({ empresaId, unidadeId }) {
  const mes = mesDe(diaEm(agora()));
  const [{ done }, linhas] = await Promise.all([
    gastoDoMes({ empresaId, unidadeId }, mes),
    consultar(`SELECT f.id, f.competencia, f.total_centavos AS centavos, f.situacao, f.vencimento, f.paga_em, f.metodo, u.nome AS unidade, (SELECT count(DISTINCT i.missao_id)::int FROM fatura_itens i WHERE i.fatura_id = f.id) AS missoes
      FROM faturas f LEFT JOIN unidades u ON u.id = f.unidade_id WHERE f.empresa_id = :empresaId ${unidadeId ? "AND f.unidade_id = :unidadeId" : ""} ORDER BY f.competencia DESC, u.nome`, { empresaId, unidadeId }),
  ]);
  return {
    gastos: { mes, nome: nomeDoMes(mes), total: done },
    faturas: linhas.map((f) => ({ id: f.id, competencia: f.competencia, nome: nomeDoMes(f.competencia), missions: f.missoes, total: reais(f.centavos), status: f.situacao === "paga" ? "Paga" : "Em aberto", vencimento: f.vencimento, unidade: f.unidade ?? "" })),
  };
}
const termos = async ({ conta, area }) => {
  const aceites = await aceitesDe(conta.id);
  return legalFor(area).flatMap((t) => aceites.map((a) => ({ id: `aceite-${t.href.slice(1)}-${a.versao}`, name: t.name, href: t.href, ...a })));
};
/** Cada papel da empresa recebe só a parte que cuida. */
export async function listar(q) {
  const dinheiro = !q.gestor || pode(q.gestor, "dinheiro");
  if (!dinheiro) exigirResponsavel(q, "Os documentos ficam com outra pessoa.");
  const [docs, papeis, aceitos] = await Promise.all([responde(q) ? enviados(q) : {}, q.gestor ? faturas(q.gestor) : pagamentos(q.conta.id), termos(q)]);
  return { ...docs, [q.gestor ? "cobranca" : "pagamentos"]: papeis, termos: aceitos };
}
