/** Entrar e sair de uma turma. Quem pode entrar está em turmas-quem-entra; a saída de quem parou a conta, em turmas-sair. */
import { contar } from "../../middlewares/limite.js";
import { Autonomo, sequelize, Turma, TurmaInscricao } from "../../models/index.js";
import { conflito, naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { mudou } from "../avisos/avisar.service.js";
import { horarioOcupado } from "../missoes/horario-ocupado.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { OCUPAM_LUGAR, PEDIDOS_POR_MINUTO } from "./turmas.constants.js";
import { conferirQuemEntra } from "./turmas-quem-entra.service.js";
import { cancelaAte, inscritosEm, turmaNoHorario, verTurma } from "./turmas.service.js";

async function travar(id, transaction) {
  const t = await Turma.findByPk(id, { lock: true, transaction });
  if (!t) throw naoExiste("Não encontramos esta turma.");
  return t;
}
const minha = (turmaId, contaId, transaction) => TurmaInscricao.findOne({ where: { turmaId, contaId }, lock: true, transaction });

export async function inscrever(conta, id) {
  await contar(`turma:${conta.id}`, PEDIDOS_POR_MINUTO, 60);
  return sequelize.transaction(async (transaction) => {
    // A turma primeiro: o último lugar tem uma fila só. Depois a pessoa: é a mesma fila da reserva de missão.
    const t = await travar(id, transaction);
    await Autonomo.findByPk(conta.id, { attributes: ["contaId"], lock: true, transaction });
    const antes = await minha(id, conta.id, transaction), n = (await inscritosEm([id], transaction)).get(id) ?? 0;
    if (antes && OCUPAM_LUGAR.includes(antes.situacao)) return verTurma(t, n, antes); // o celular repetiu
    const { versao, valores } = await regrasAgora(transaction); // quem entra e o prazo para cancelar são os de agora
    await conferirQuemEntra(conta.id, valores, transaction);
    if (t.canceladaEm) throw naoPermitido("turma-cancelada", "Esta turma foi cancelada.");
    if (!t.dia) throw naoPermitido("turma-sem-data", "Esta turma ainda não tem dia marcado.");
    if (t.inicioEm <= agora()) throw naoPermitido("turma-comecou", "Esta turma já começou.");
    if (n >= t.lugares) throw conflito("turma-lotada", "Os lugares desta turma acabaram.");
    const missao = await horarioOcupado(conta.id, t, transaction);
    if (missao) throw naoPermitido("horario-ocupado", `Você já tem uma missão neste horário: ${missao.text}.`, { choque: missao });
    const outra = await turmaNoHorario(conta.id, t, transaction, id);
    if (outra) throw naoPermitido("horario-de-turma", `Você já tem uma turma neste horário: ${outra.text}.`, { choqueTurma: outra });
    const nova = { situacao: "inscrita", inscritaEm: agora(), canceladaEm: null, saida: "", regraVersao: versao };
    const i = antes ? await antes.update(nova, { transaction }) : await TurmaInscricao.create({ turmaId: id, contaId: conta.id, ...nova }, { transaction });
    await mudou({ conta: conta.id }, transaction);
    return verTurma(t, n + 1, i);
  });
}
/** Sair libera o lugar na hora. Repetir não é erro. */
export const desistir = (conta, id) => sequelize.transaction(async (transaction) => {
  const t = await travar(id, transaction), i = await minha(id, conta.id, transaction);
  if (!i) throw naoExiste("Você não está nesta turma.");
  if (i.situacao !== "cancelada") {
    if (i.situacao !== "inscrita" || t.inicioEm <= agora()) throw naoPermitido("turma-comecou", "A turma já começou, então não dá mais para cancelar.");
    if (!t.canceladaEm && cancelaAte(t, i) < agora()) throw naoPermitido("prazo", "O prazo para cancelar terminou. Se não puder ir, fale com o suporte.");
    await i.update({ situacao: "cancelada", canceladaEm: agora(), saida: "pessoa" }, { transaction });
    await mudou({ conta: conta.id }, transaction);
  }
  return verTurma(t, (await inscritosEm([id], transaction)).get(id));
});
