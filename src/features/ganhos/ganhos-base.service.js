import { Op } from "sequelize";
import { Repasse } from "../../models/index.js";
import { proximoRepasse } from "../../utils/calendario.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, somarDias } from "../../utils/tempo.js";
import { BASE_DIAS } from "./ganhos.constants.js";
import { comItens, emAberto, ganhoTela, retidos, ultimoQueFalhou } from "./ganhos-lista.service.js";

/** Pix que falhou não conta como recebido: os ganhos dele já voltaram para o próximo. */
export const VALEM = ["pago", "enviando"];
/** `next.items` são os ganhos confirmados e não pagos, retidos inclusive. As listas vão do mais antigo ao mais novo, como a tela espera. */
export async function ganhosBase(contaId) {
  const hoje = diaEm(agora());
  const [abertos, repasses, { holds, descontados }, falhou] = await Promise.all([
    emAberto(contaId),
    Repasse.findAll({ where: { contaId, situacao: VALEM, dia: { [Op.gte]: somarDias(hoje, -BASE_DIAS) } }, order: [["dia", "ASC"], ["criadoEm", "ASC"]] }).then(comItens),
    retidos(contaId), ultimoQueFalhou(contaId),
  ]);
  return { next: { date: proximoRepasse(hoje), items: abertos.map(ganhoTela) }, paid: repasses.filter((r) => !r.early), advances: repasses.filter((r) => r.early), holds, descontados, falhou };
}
