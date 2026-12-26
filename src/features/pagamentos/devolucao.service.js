/**
 * O Pix que voltou depois de pago. Tudo aqui conta pelo TOTAL que já voltou deste envio, e nunca por "mais uma devolução":
 * aviso repetido, conferência e equipe dizendo a mesma coisa dão o mesmo total, e o valor volta para a pessoa uma vez só.
 * A documentação da Efí diz que existe o aviso de devolução recebida, mas não mostra o formato nem se a consulta traz o valor.
 * Por isso o aviso só manda olhar. Sem o valor na consulta, o Pix fica marcado para a equipe conferir.
 */
import { Op } from "sequelize";
import { Auditoria, Ganho, Repasse, sequelize } from "../../models/index.js";
import { provedorDe } from "../../providers/pagamentos/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { emReais } from "../../utils/moeda.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { avisarPixDevolvido } from "../avisos/avisos-prontos.service.js";
import { avisarDonos } from "../equipe-donos/equipe-donos.service.js";
import { consulta } from "../faturas/faturas-lista.service.js";
import { passarAdiante } from "../ganhos/repasse-previsto.service.js";
import { aplicarPix, devolver, travarCarteira } from "./pix.service.js";
import { anotarProblema } from "./problemas.service.js";

const MOTIVO = "O banco devolveu este Pix.", CREDITO = /^cred-([0-9a-f-]{36})-/;
/** Tira `soltar` centavos dos ganhos deste Pix. O último pode ser partido: a parte que voltou vira outro ganho, ligado ao da missão. */
async function soltarGanhos(r, soltar, transaction) {
  let falta = soltar;
  const parte = (g, centavos) => Ganho.create({ contaId: r.contaId, participacaoId: g.participacaoId, missaoId: g.missaoId, centavos, modo: r.modo, regraVersao: g.regraVersao, repassePrevisto: g.repassePrevisto, voltaDe: g.voltaDe ?? g.id }, { transaction });
  const contestacao = r.idExterno?.match(CREDITO)?.[1];
  if (contestacao) {
    const [{ id }] = await consulta("SELECT ganho_id AS id FROM contestacoes WHERE id = :contestacao", { contestacao }, transaction);
    await parte(await Ganho.findByPk(id, { transaction }), falta);
  } else for (const g of await Ganho.findAll({ where: { repasseId: r.id, centavos: { [Op.gt]: 0 } }, order: [["centavos", "DESC"], ["id", "ASC"]], transaction })) {
    if (!falta) break;
    const vai = Math.min(g.centavos, falta); falta -= vai;
    if (vai === g.centavos) await g.update({ repasseId: null }, { transaction });
    else { await g.update({ centavos: g.centavos - vai }, { transaction }); await parte(g, vai); }
  }
  if (falta && !contestacao) throw new Error("os ganhos deste Pix não somam o valor dele");
  await passarAdiante(r.contaId, transaction);
}
/**
 * `total`: quanto deste envio já voltou, em centavos. Devolve repetido, falhou (voltou tudo), parte ou divergente.
 * A taxa da antecipação volta na mesma proporção: a pessoa não paga por adiantar o que não recebeu. Voltou tudo, volta toda, como no manual.
 */
export async function registrarDevolucao(r, total, motivo, transaction) {
  const delta = total - r.devolvidoCentavos;
  if (r.situacao !== "pago" || delta <= 0) return "repetido";
  if (delta > r.centavos) { await anotarProblema("devolucao-maior", r.idExterno, { enviado: r.centavos + r.devolvidoCentavos, voltou: total }, transaction); return "divergente"; }
  const marcas = { devolvidoCentavos: total, devolvidoEm: agora(), devolucaoAConferirEm: null };
  if (delta === r.centavos) { await devolver(r, motivo, transaction); await r.update(marcas, { transaction }); return "falhou"; }
  const taxa = Math.round((r.taxaCentavos * (r.centavos - delta)) / r.centavos);
  const itensEnviados = r.itensEnviados ?? (await Ganho.findAll({ where: { repasseId: r.id, centavos: { [Op.gt]: 0 } }, attributes: ["id", "centavos"], transaction })).map((g) => ({ ganho: g.id, centavos: g.centavos }));
  await soltarGanhos(r, delta + r.taxaCentavos - taxa, transaction);
  await r.update({ ...marcas, itensEnviados, centavos: r.centavos - delta, taxaCentavos: taxa, taxaVoltouCentavos: r.taxaVoltouCentavos + r.taxaCentavos - taxa, repartidoCentavos: r.repartidoCentavos + delta }, { transaction });
  await avisarPixDevolvido(r, `${r.idExterno}:${total}`, transaction);
  return "parte";
}
/** O que a consulta à Efí mostrou. Só vale para o envio de agora: o de antes de um reenvio já foi resolvido. */
export const aplicarDevolucao = (repasseId, idExterno, total) => sequelize.transaction(async (transaction) => {
  const alvo = await Repasse.findByPk(repasseId, { attributes: ["contaId"], transaction });
  await travarCarteira(alvo.contaId, transaction);
  const r = await Repasse.findByPk(repasseId, { lock: true, transaction });
  if (r.idExterno !== idExterno) return "ignorado";
  const antes = r.devolvidoCentavos, resultado = await registrarDevolucao(r, total, MOTIVO, transaction);
  if (["falhou", "parte"].includes(resultado)) await Auditoria.create({ acao: "pix.devolvido", alvo: r.id, detalhe: { idExterno, voltou: total - antes, total, de: "pago", motivo: MOTIVO, sozinho: true }, em: agora() }, { transaction });
  return resultado;
});
/** Chegou aviso de devolução. `marca` é o código dela no banco: cada uma chama a equipe no máximo uma vez. */
export async function conferirDevolucao(alvo, marca) {
  const p = await provedorDe(alvo).consultarPix(alvo.idExterno);
  if (p.situacao === "pago") await aplicarPix({ ...p, id: alvo.idExterno });
  if (p.devolvido) return;
  const r = await Repasse.findByPk(alvo.id);
  if (r.devolvidoEm && r.situacao === "falhou") return; // a equipe já registrou tudo
  const nova = await anotarProblema("pix-devolvido", `${alvo.idExterno}/${marca}`, { repasse: r.id, conta: r.contaId, enviado: r.centavos + r.devolvidoCentavos, registrado: r.devolvidoCentavos });
  if (!nova) return;
  await Repasse.update({ devolucaoAConferirEm: agora() }, { where: { id: r.id } });
  await avisarDonos("Um Pix voltou para a conta da Efí", `A Efí avisou que devolveu um Pix de ${emReais(r.centavos + r.devolvidoCentavos)}, e a consulta não mostra quanto voltou. Veja o valor no extrato da Efí e registre no Pix, em Dinheiro. Até lá, a comissão e a passagem de saldo esperam.`);
}
export const devolucaoAConferir = (transaction) => Repasse.count({ where: { devolucaoAConferirEm: { [Op.ne]: null } }, transaction });

const POR_VEZ = 100, OLHA_DIAS = 90;
/** De hora em hora, um pouco por vez: o aviso pode se perder. Na primeira semana, todo dia; depois, uma vez por semana, até 90 dias. */
export async function procurarDevolvidos() {
  const placar = { vistos: 0, falhas: 0 }, linhas = await consulta(`UPDATE repasses SET devolucao_vista_em = :agora WHERE id IN (
    SELECT id FROM repasses WHERE modo = 'automatico' AND situacao = 'pago' AND tentado_em IS NOT NULL AND pago_em > CAST(:agora AS timestamptz) - interval '${OLHA_DIAS} days'
      AND (devolucao_vista_em IS NULL OR devolucao_vista_em < CAST(:agora AS timestamptz) - CASE WHEN pago_em > CAST(:agora AS timestamptz) - interval '7 days' THEN interval '20 hours' ELSE interval '156 hours' END)
    ORDER BY devolucao_vista_em NULLS FIRST LIMIT ${POR_VEZ} FOR UPDATE SKIP LOCKED) RETURNING id, id_externo AS "idExterno", modo, provedor, credencial_id AS "credencialId"`, { agora: agora() });
  for (const l of linhas) try {
    const p = await provedorDe(l).consultarPix(l.idExterno);
    if (p.devolvido) await aplicarDevolucao(l.id, l.idExterno, p.devolvido);
    placar.vistos += 1;
  } catch (e) { placar.falhas += 1; log.error({ repasse: l.id, motivo: e.message }, "não deu para ver se o Pix voltou"); }
  return placar;
}
/** O valor que a equipe digitou, conferido. Sem ele, voltou tudo. */
export function totalDaEquipe(r, valor) {
  const enviado = r.centavos + (r.situacao === "pago" ? r.devolvidoCentavos : 0);
  if (valor === undefined) return enviado;
  const total = Math.round(valor * 100);
  if (total > enviado) throw naoPermitido("valor", `Este Pix foi de ${emReais(enviado)}.`, { campo: "valor" });
  if (total && total < r.devolvidoCentavos) throw naoPermitido("valor", `Já estão registrados ${emReais(r.devolvidoCentavos)}. Diga o total que voltou até agora.`, { campo: "valor" });
  return total;
}
