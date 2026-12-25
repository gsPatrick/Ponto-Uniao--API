import { Op } from "sequelize";
import { Repasse } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, somarDias } from "../../utils/tempo.js";
import { BASE_DIAS } from "./ganhos.constants.js";
import { comItens, emAberto, ganhoTela, retidos, ultimoQueFalhou } from "./ganhos-lista.service.js";
import { proximoPix } from "./repasse-previsto.service.js";

/** Pix que falhou não conta como recebido: os ganhos dele já voltaram para o próximo. */
export const VALEM = ["pago", "enviando"];
/** `next.items` são os ganhos confirmados e não pagos, retidos inclusive; cada um diz o seu `repasse`. `next.total` é só o que sai em `next.date`; o que sai em outro dia vem em `next.later`. As listas vão do mais antigo ao mais novo, como a tela espera. */
export const proximoTela = (p, abertos) => ({ date: p.date, total: reais(p.centavos), later: p.depois.map((d) => ({ date: d.date, total: reais(d.centavos), n: d.n })), items: abertos.map(ganhoTela) });
export async function ganhosBase(contaId) {
  const hoje = diaEm(agora());
  const [abertos, repasses, { holds, descontados }, falhou, proximo] = await Promise.all([
    emAberto(contaId),
    Repasse.findAll({ where: { contaId, situacao: VALEM, dia: { [Op.gte]: somarDias(hoje, -BASE_DIAS) } }, order: [["dia", "ASC"], ["criadoEm", "ASC"]] }).then(comItens),
    retidos(contaId), ultimoQueFalhou(contaId), proximoPix(contaId),
  ]);
  return { next: proximoTela(proximo, abertos), paid: repasses.filter((r) => !r.early), advances: repasses.filter((r) => r.early), holds, descontados, falhou };
}
