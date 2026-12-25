/** O ok de fora, com data e o que foi dito. O "não" também entra: ele tira o ok de antes. */
import { Auditoria, ParecerGateway, sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";
import { exigirSenha } from "../conta/seguranca.service.js";
import { avisarDonos } from "../equipe-donos/equipe-donos.service.js";
import { QUEM, pareceres } from "./falta-para-ativar.service.js";

export const verPareceres = async () => (await pareceres()).map((p) => ({ quem: p.quem, nome: QUEM[p.quem], ok: p.ok, dia: p.dia, nota: p.nota }));
export async function gravarParecer(equipe, { senha, ...dados }, ip) {
  await exigirSenha(equipe, senha);
  await sequelize.transaction(async (transaction) => {
    const p = await ParecerGateway.create({ ...dados, por: equipe.id }, { transaction });
    await Auditoria.create({ contaId: equipe.id, acao: "gateway.parecer", alvo: p.id, detalhe: dados, ip, em: agora() }, { transaction });
  });
  await avisarDonos("Um parecer sobre o modo automático foi registrado", `De: ${QUEM[dados.quem]}. Resposta: ${dados.ok ? "sim" : "não"}. Quem registrou: ${equipe.email}.`);
  return verPareceres();
}
