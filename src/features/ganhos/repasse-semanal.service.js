/** Todo dia: um Pix por pessoa (e por modo) com os ganhos marcados para hoje. O dia está gravado em cada ganho. Rodar de novo não paga de novo. */
import { sequelize } from "../../models/index.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { abrirPix, enviar, travarCarteira } from "../pagamentos/pix.service.js";
import { conferirSaldoDaSaida, continuarSaida } from "../pagamentos/saida.service.js";
import { consulta, emAberto } from "./ganhos-lista.service.js";
import { passarAdiante } from "./repasse-previsto.service.js";

const JUNTOS = 2; // quantas pessoas por vez, para não ocupar o banco inteiro
/** Se a tarefa atrasar, cada dia que passou ainda vira o seu Pix. O que não pode sair vai para o repasse seguinte. */
const abrir = (contaId, hoje) => sequelize.transaction(async (transaction) => {
  const autonomo = await travarCarteira(contaId, transaction);
  const ganhos = autonomo?.pixCifrado ? (await emAberto(contaId, { livres: true }, transaction)).filter((g) => g.previsto <= hoje) : [];
  const prontos = [];
  for (const dia of [...new Set(ganhos.map((g) => g.previsto))].sort()) {
    // Na virada, a pessoa pode ter ganhos dos dois modos: cada um sai da sua conta, em um Pix próprio.
    for (const deste of Object.values(Object.groupBy(ganhos.filter((g) => g.previsto === dia), (g) => g.modo))) {
      if (deste.some((g) => g.centavos > 0)) prontos.push(await abrirPix({ autonomo, ganhos: deste, tipo: "semanal", dia, naFila: true }, transaction));
    }
  }
  await passarAdiante(contaId, transaction);
  return prontos;
});
export async function fecharRepasses() {
  const hoje = diaEm(agora());
  const contas = await consulta("SELECT DISTINCT conta_id AS id FROM ganhos WHERE repasse_id IS NULL AND repasse_previsto <= :hoje", { hoje });
  const placar = { dia: hoje, criados: 0, pagos: 0, falhas: 0, naFila: 0 };
  const cuidar = async ({ id }) => {
    try {
      for (const repasse of await abrir(id, hoje)) {
        placar.criados += 1;
        if (repasse.modo === "automatico") { placar.naFila += 1; continue; } // primeiro abre o de todos; depois a fila anda em ordem, um por vez
        const r = await enviar(repasse);
        if (r === "pago") placar.pagos += 1;
        if (r === "falhou") placar.falhas += 1;
      }
    } catch (e) { placar.falhas += 1; log.error({ conta: id, motivo: e.message }, "repasse não fechou"); }
  };
  for (let i = 0; i < contas.length; i += JUNTOS) await Promise.all(contas.slice(i, i + JUNTOS).map(cuidar));
  if (placar.naFila) { await conferirSaldoDaSaida(); await continuarSaida(); }
  return placar;
}
