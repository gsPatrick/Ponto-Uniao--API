/** Aba Gastos: o que a pessoa anota, quanto guarda e quanto sobra. */
import { Gasto } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { mesMais } from "../../utils/calendario.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { emPartes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { VALEM } from "./ganhos-base.service.js";
import { consulta } from "./ganhos-lista.service.js";

const tela = (g) => ({ id: g.id, tipo: g.tipo, valor: reais(g.centavos), data: g.dia, nota: g.nota });
export async function verGastos(conta, { periodo, limite, cursor }) {
  const mes = { mes: mesDe(diaEm(agora())), anterior: mesMais(mesDe(diaEm(agora())), -1), tudo: null }[periodo];
  const valores = { contaId: conta.id, mes, valem: VALEM, limite, cursor };
  const dentro = mes ? "AND to_char(dia, 'YYYY-MM') = :mes" : "";
  const [itens, tipos, [pix]] = await Promise.all([
    consulta(`SELECT id, tipo, centavos, dia, nota FROM gastos WHERE conta_id = :contaId ${dentro} ORDER BY dia DESC, criado_em DESC, id LIMIT :limite OFFSET :cursor`, valores),
    consulta(`SELECT tipo, count(*) AS n, sum(centavos)::bigint AS centavos FROM gastos WHERE conta_id = :contaId ${dentro} GROUP BY tipo ORDER BY centavos DESC`, valores),
    consulta(`SELECT coalesce(sum(centavos), 0)::bigint AS centavos FROM repasses WHERE conta_id = :contaId AND situacao IN (:valem) ${dentro}`, valores),
  ]);
  const gasto = tipos.reduce((t, x) => t + x.centavos, 0);
  const guardado = Math.round((Math.max(0, pix.centavos - gasto) * Number(conta.preferencias.reserva ?? 0)) / 100);
  return {
    ...emPartes(itens.map(tela), tipos.reduce((t, x) => t + x.n, 0), { limite, cursor }),
    recebido: reais(pix.centavos), gasto: reais(gasto), guardado: reais(guardado), sobrou: reais(pix.centavos - gasto - guardado),
    tipos: tipos.map((x) => ({ id: x.tipo, name: x.tipo, n: x.n, value: reais(x.centavos) })),
  };
}
const campos = ({ tipo, valor, data, nota }) => Object.fromEntries(Object.entries({ tipo, centavos: valor === undefined ? undefined : paraCentavos(valor), dia: data, nota }).filter(([, v]) => v !== undefined));
export const anotar = async (contaId, dados) => tela(await Gasto.create({ contaId, nota: "", ...campos(dados) }));
export async function mudarGasto(contaId, id, dados) {
  const g = await Gasto.findOne({ where: { id, contaId } });
  if (!g) throw naoExiste("Não encontramos este gasto.");
  return tela(await g.update(campos(dados)));
}
export async function apagarGasto(contaId, id) {
  if (!(await Gasto.destroy({ where: { id, contaId } }))) throw naoExiste("Não encontramos este gasto.");
}
