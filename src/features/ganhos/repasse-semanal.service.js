/** Toda sexta: um Pix por pessoa com tudo o que a loja confirmou. Rodar de novo não paga de novo. */
import { Repasse, sequelize } from "../../models/index.js";
import { ultimoRepasse } from "../../utils/calendario.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, instante, somarDias } from "../../utils/tempo.js";
import { abrirPix, enviar, travarCarteira } from "../pagamentos/pix.service.js";
import { consulta, emAberto } from "./ganhos-lista.service.js";

const JUNTOS = 5; // quantas pessoas por vez, para não ocupar o banco inteiro
const abrir = (contaId, dia, corte) => sequelize.transaction(async (transaction) => {
  const autonomo = await travarCarteira(contaId, transaction);
  if (!autonomo?.pixCifrado || await Repasse.count({ where: { contaId, dia, tipo: "semanal" }, transaction })) return null;
  const ganhos = await emAberto(contaId, { corte, livres: true }, transaction);
  return ganhos.some((g) => g.centavos > 0) ? abrirPix({ autonomo, ganhos, tipo: "semanal", dia }, transaction) : null;
});
/** Se a tarefa atrasar, ainda fecha a última sexta, só com o que já estava confirmado até o fim dela. */
export async function fecharRepasses() {
  const dia = ultimoRepasse(diaEm(agora()));
  const corte = instante(somarDias(dia, 1), 0);
  const contas = await consulta(`SELECT DISTINCT g.conta_id AS id FROM ganhos g WHERE g.repasse_id IS NULL AND g.criado_em < :corte
    AND NOT EXISTS (SELECT 1 FROM repasses r WHERE r.conta_id = g.conta_id AND r.dia = :dia AND r.tipo = 'semanal')`, { corte, dia });
  const placar = { dia, criados: 0, pagos: 0, falhas: 0 };
  const cuidar = async ({ id }) => {
    try {
      const repasse = await abrir(id, dia, corte);
      if (!repasse) return;
      placar.criados += 1;
      const r = await enviar(repasse);
      if (r === "pago") placar.pagos += 1;
      if (r === "falhou") placar.falhas += 1;
    } catch (e) { placar.falhas += 1; log.error({ conta: id, motivo: e.message }, "repasse não fechou"); }
  };
  for (let i = 0; i < contas.length; i += JUNTOS) await Promise.all(contas.slice(i, i + JUNTOS).map(cuidar));
  return placar;
}
