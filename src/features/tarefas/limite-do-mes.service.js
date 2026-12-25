/** Avisa quem cuida do dinheiro quando a empresa chega perto do limite que ela mesma escolheu, e quando passa. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";
import { gastoDoMes } from "../empresa-missoes/numeros-empresa.service.js";

const PERTO = 0.8; // igual ao front
export async function avisarLimites() {
  const mes = mesDe(diaEm(agora()));
  const empresas = await sequelize.query(`SELECT e.id, e.limite_centavos AS limite FROM empresas e WHERE e.limite_centavos > 0 AND e.situacao <> 'desativada'
    AND EXISTS (SELECT 1 FROM missoes m WHERE m.empresa_id = e.id AND m.cancelada_em IS NULL AND m.dia >= CAST(:mes || '-01' AS date) AND m.dia < CAST(:mes || '-01' AS date) + interval '1 month')
    AND NOT EXISTS (SELECT 1 FROM eventos v WHERE v.chave = 'limite:' || e.id || ':' || :mes || ':' || e.limite_centavos || ':passou')`, { replacements: { mes }, type: QueryTypes.SELECT });
  return cadaUm(empresas, async ({ id, limite }) => {
    const { done, booked } = await gastoDoMes({ empresaId: id }, mes);
    const total = Math.round((done + booked) * 100);
    if (total <= limite * PERTO) return;
    const passou = total > limite;
    await sequelize.transaction((t) => avisar({ empresa: id, permissao: "dinheiro", tipo: "limite", titulo: passou ? "Limite do mês passou" : "Perto do limite do mês", texto: "Toque para ver os gastos, com as reservas.", chave: `limite:${id}:${mes}:${limite}:${passou ? "passou" : "perto"}` }, t));
  });
}
