/** O que venceu: suspensões, convites e documentos pedidos. */
import { QueryTypes } from "sequelize";
import { Suspensao, sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { diaMes } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";

const RECUPERA = "interval '7 days'"; // [EX]
const buscar = (sql) => sequelize.query(sql, { replacements: { agora: agora(), hoje: diaEm(agora()) }, type: QueryTypes.SELECT });

/** No dia `ate` a pessoa já pode reservar. Com outra suspensão valendo, ela termina sem dizer que está tudo liberado. */
export async function encerrarSuspensoes() {
  const lista = await buscar("SELECT id FROM suspensoes WHERE encerrada_em IS NULL AND ate <= :hoje ORDER BY ate");
  return cadaUm(lista, ({ id }) => sequelize.transaction(async (transaction) => {
    const s = await Suspensao.findByPk(id, { lock: true, transaction });
    if (s.encerradaEm) return;
    await s.update({ encerradaEm: agora(), encerradaMotivo: "prazo" }, { transaction });
    if (await Suspensao.count({ where: { contaId: s.contaId, encerradaEm: null }, transaction })) return;
    await avisar({ conta: s.contaId, tipo: "evento", titulo: "Suas reservas foram liberadas", texto: "A suspensão terminou. Você já pode reservar.", chave: `suspensao:${id}` }, transaction);
  }), { juntos: 1 });
}
export async function avisarConvites() {
  const lista = await buscar(`SELECT g.id, g.empresa_id AS empresa, g.nome, extract(epoch FROM g.convite_vence_em)::bigint AS vence FROM gestores g
    WHERE g.conta_id IS NULL AND g.aceito_em IS NULL AND g.removido_em IS NULL AND g.convite_vence_em <= :agora AND g.convite_vence_em > :agora::timestamptz - ${RECUPERA}`);
  return cadaUm(lista, (g) => sequelize.transaction((t) => avisar({ empresa: g.empresa, permissao: "pessoas", tipo: "evento", titulo: `O convite de ${g.nome} venceu`, texto: "Para mandar outro, abra Conta, Gestores.", chave: `convite:${g.id}:${g.vence}` }, t)));
}
/** Avisa na véspera e quando passa do prazo. Quem decide o que fazer depois é a equipe. */
export async function avisarDocumentos() {
  const lista = await buscar(`SELECT id, conta_id AS conta, ate, (ate < :hoje::date) AS venceu FROM documentos
    WHERE pedido AND situacao = 'falta' AND ate IS NOT NULL AND ate <= :hoje::date + 1 AND ate > :hoje::date - ${RECUPERA}`);
  return cadaUm(lista, (d) => sequelize.transaction((t) => avisar({
    conta: d.conta, tipo: "evento", titulo: d.venceu ? "O prazo do documento terminou" : "Falta enviar um documento",
    texto: d.venceu ? "Envie assim que puder, em Documentos e dados." : `Envie até ${diaMes(d.ate)}, em Documentos e dados.`, chave: `documento:${d.id}:${d.ate}:${d.venceu ? "venceu" : "falta"}`,
  }, t)));
}
