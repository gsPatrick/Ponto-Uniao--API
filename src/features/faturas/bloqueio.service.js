/** Fatura vencida: avisa, bloqueia quem passou do prazo e libera quem pagou. Bloqueada, a empresa só não publica. */
import { Empresa, sequelize } from "../../models/index.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { log } from "../../utils/log.js";
import { regraSql } from "../../utils/regra-sql.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { textoLiberada } from "../alertas/alertas.service.js";
import { avisar } from "../avisos/avisar.service.js";
import { versaoDoConteudo } from "../conteudo/conteudos-ler.service.js";
import { consulta } from "./faturas-lista.service.js";
import { MOTIVO_DIVIDA } from "./faturas.constants.js";

const primeira = (vencida) => `SELECT id FROM faturas f WHERE f.empresa_id = :id AND f.situacao = 'aberta' AND ${vencida} ORDER BY f.vencimento LIMIT 1`;
/** Passou dos dias de atraso que valiam quando a fatura fechou. */
const BLOQUEIA = `f.vencimento < CAST(:hoje AS date) - ${regraSql("FATURA_BLOQUEIA_DIAS", "f.regra_versao")}::int`;

export const temVencida = async (id, transaction) => (await consulta(primeira("f.vencimento < :hoje"), { id, hoje: diaEm(agora()) }, transaction)).length > 0;
/** Chamar com a empresa travada. Pagou a última vencida, volta a publicar. O que a equipe bloqueou, só a equipe libera. */
export async function liberarSePagou(empresa, transaction) {
  if (empresa.situacao !== "bloqueada" || empresa.bloqueioOrigem !== "divida" || await temVencida(empresa.id, transaction)) return false;
  await empresa.update({ situacao: "ativa", motivo: "", bloqueioOrigem: null, bloqueioVersao: null }, { transaction });
  await avisar({ empresa: empresa.id, permissao: "publicar", modelo: "conta-liberada", dados: { explicacao: await textoLiberada(empresa.id, transaction) } }, transaction);
  return true;
}
export async function bloquearAtrasadas() {
  const valores = { hoje: diaEm(agora()), agora: agora() };
  const alvos = await consulta(`SELECT DISTINCT e.id FROM empresas e JOIN faturas f ON f.empresa_id = e.id AND f.situacao = 'aberta' AND ${BLOQUEIA} WHERE e.situacao = 'ativa'
    AND NOT EXISTS (SELECT 1 FROM auditoria a WHERE a.alvo = e.id::text AND a.acao = 'empresa.liberar' AND a.em > :agora::timestamptz - ${regraSql("FATURA_LIBERADA_DIAS", "f.regra_versao")} * interval '1 day')`, valores);
  let bloqueadas = 0;
  for (const { id } of alvos) {
    try {
      await sequelize.transaction(async (transaction) => {
        // Trava antes de olhar: o pagamento pode estar chegando neste instante.
        const empresa = await Empresa.findByPk(id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
        const [divida] = await consulta(primeira(BLOQUEIA), { id, hoje: valores.hoje }, transaction);
        if (empresa.situacao !== "ativa" || !divida) return;
        await empresa.update({ situacao: "bloqueada", motivo: MOTIVO_DIVIDA, bloqueioOrigem: "divida", bloqueioVersao: await versaoDoConteudo(transaction) }, { transaction });
        await avisar({ empresa: id, permissao: "dinheiro", modelo: "bloqueio-divida", chave: `bloqueio:${divida.id}:${diaEm(agora())}` }, transaction);
        bloqueadas += 1;
      });
    } catch (e) { log.error({ empresa: id, motivo: e.message }, "bloqueio não feito"); }
  }
  return { bloqueadas };
}
/** O modelo do aviso é "fatura-" mais o id. Um aviso por fase, mesmo que a tarefa pule um dia ou rode duas vezes. */
const FASES = [
  { id: "venceu", vale: (f, hoje) => f.vencimento < hoje },
  { id: "hoje", vale: (f, hoje) => f.vencimento === hoje },
  { id: "perto", vale: () => true },
];
export async function avisarVencimentos() {
  const hoje = diaEm(agora());
  const faturas = await consulta(`SELECT id, empresa_id AS empresa, unidade_id AS unidade, competencia, vencimento FROM faturas f WHERE situacao = 'aberta' AND vencimento <= CAST(:hoje AS date) + ${regraSql("FATURA_AVISA_DIAS", "f.regra_versao")}::int`, { hoje });
  let avisadas = 0;
  for (const f of faturas) {
    const fase = FASES.find((x) => x.vale(f, hoje));
    const chave = `fatura:${f.id}:${fase.id}`;
    try {
      await sequelize.transaction(async (transaction) => {
        if ((await consulta("SELECT 1 FROM eventos WHERE chave = :chave", { chave }, transaction)).length) return;
        await avisar({ empresa: f.empresa, unidade: f.unidade, permissao: "dinheiro", modelo: `fatura-${fase.id}`, dados: { mes: nomeDoMes(f.competencia) }, chave }, transaction);
        avisadas += 1;
      });
    } catch (e) { log.error({ fatura: f.id, motivo: e.message }, "aviso de vencimento não feito"); }
  }
  return { avisadas };
}
