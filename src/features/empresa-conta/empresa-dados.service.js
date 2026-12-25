import { Auditoria, Empresa, sequelize } from "../../models/index.js";
import { paraCentavos } from "../../utils/horas.js";
import { mudou } from "../avisos/avisar.service.js";
import { escolher } from "../conteudo/listas.service.js";
import { verCobranca, verDados } from "./empresa-base.service.js";

/**
 * Trava a empresa: quem mexe em gestores, unidades ou dados ao mesmo tempo entra em fila.
 * NO KEY UPDATE não segura quem só publica missão. Toda mudança fica registrada, com quem fez.
 */
export const comEmpresa = (req, acao, fn) => sequelize.transaction(async (transaction) => {
  const empresa = await Empresa.findByPk(req.empresa.id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  const { resposta, alvo = empresa.id, detalhe = {} } = await fn(empresa, transaction);
  await Auditoria.create({ contaId: req.conta.id, acao, alvo, detalhe, ip: req.ip }, { transaction });
  await mudou({ empresa: empresa.id }, transaction);
  return resposta;
});
const salvar = (acao, ver, preparar = (v) => v) => (req, mudancas) => comEmpresa(req, acao, async (empresa, transaction) => {
  await empresa.update(await preparar(mudancas, empresa, transaction), { transaction });
  return { resposta: ver(empresa, req.gestor), detalhe: { campos: Object.keys(mudancas) } };
});
/** O tipo de negócio é uma lista do painel. O que a empresa já tinha continua valendo, mesmo desligado. */
export const salvarDados = salvar("empresa.dados", verDados, async (m, empresa, transaction) => (m.segmento === undefined ? m : { ...m, segmento: (await escolher("opcoes", "segmentos", m.segmento, { campo: "segmento", erro: "Escolha um dos tipos.", atual: empresa.segmento }, transaction)).id }));
/** O modo novo vale para as próximas missões; as publicadas já guardam se foram pagas antes. */
export const salvarCobranca = salvar("empresa.cobranca", verCobranca, ({ limite, ...m }) => ({ ...m, ...(limite !== undefined && { limiteCentavos: paraCentavos(Number(limite)) }) }));
