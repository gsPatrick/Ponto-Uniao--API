/** Todo dia: avisa os donos antes de o certificado vencer e apaga do banco a credencial antiga que já não lê avisos. */
import { Op, QueryTypes } from "sequelize";
import { regra } from "../../config/regras.js";
import { Auditoria, CredencialGateway, sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { diaPorExtenso } from "../../utils/calendario.js";
import { agora, daqui } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { avisarDonos } from "../equipe-donos/equipe-donos.service.js";

async function avisarVencimento({ id }) {
  // Grava antes de mandar: duas cópias da API não avisam duas vezes.
  const aviso = await sequelize.transaction(async (transaction) => {
    const c = await CredencialGateway.findByPk(id, { lock: true, transaction }), dias = Math.ceil((c.certificadoAte - agora()) / 864e5);
    const fase = dias <= 0 ? 0 : regra.GATEWAY_AVISA_DIAS.find((d) => dias <= d);
    if (c.situacao !== "ativa" || fase === undefined || (c.avisadoDias !== null && c.avisadoDias <= fase)) return null;
    await c.update({ avisadoDias: fase }, { transaction });
    return { dias, dia: diaPorExtenso(diaEm(c.certificadoAte)) };
  });
  if (!aviso) return;
  const { dias, dia } = aviso;
  await avisarDonos(dias <= 0 ? "O certificado da Efí venceu" : `O certificado da Efí vence em ${dias} ${dias === 1 ? "dia" : "dias"}`, dias <= 0 ? "Sem ele, a Efí recusa toda chamada. Envie um novo certificado agora." : `Gere outro na Efí e envie antes de ${dia}. A troca não para nada.`);
}
/** Registro aberto de outra conta: só esta credencial sabe dele. Na mesma conta, a que vale agora já cuida. */
async function aindaPrecisa(c, transaction) {
  if (await CredencialGateway.count({ where: { situacao: "ativa", contaIndice: c.contaIndice }, transaction })) return false;
  const [l] = await sequelize.query("SELECT EXISTS (SELECT 1 FROM repasses WHERE credencial_id = :id AND situacao = 'enviando') OR EXISTS (SELECT 1 FROM cobrancas WHERE credencial_id = :id AND situacao = 'aberta') AS tem", { replacements: { id: c.id }, type: QueryTypes.SELECT, transaction });
  return l.tem;
}
const apagarAntiga = ({ id }) => sequelize.transaction(async (transaction) => {
  const c = await CredencialGateway.findByPk(id, { lock: true, transaction });
  if (c.situacao !== "antiga" || c.antigaAte > agora() || await aindaPrecisa(c, transaction)) return;
  await c.update({ situacao: "desligada", valoresCifrados: null, desligadaEm: agora(), motivo: "Passou o prazo dos avisos." }, { transaction });
  await Auditoria.create({ acao: "gateway.desligar", alvo: id, detalhe: { antes: "antiga", sozinha: true }, em: agora() }, { transaction });
});
export async function cuidarDasCredenciais() {
  await cadaUm(await CredencialGateway.findAll({ where: { situacao: "ativa", certificadoAte: { [Op.lte]: daqui({ dias: regra.GATEWAY_AVISA_DIAS.at(-1) }) } }, attributes: ["id"] }), avisarVencimento, { juntos: 1 });
  return cadaUm(await CredencialGateway.findAll({ where: { situacao: "antiga", antigaAte: { [Op.lte]: agora() } }, attributes: ["id"] }), apagarAntiga, { juntos: 1 });
}
