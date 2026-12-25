import { Conta, Missao, Participacao, sequelize } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { diaCurto, diaEm } from "../../utils/tempo.js";
import { mudou } from "../avisos/avisar.service.js";

const MARCADAS = ["reservada", "confirmada", "presente"];
const missoesMarcadas = (contaId, transaction) => Missao.findAll({
  attributes: ["id", "funcao", "dia", "inicioMin", "duracaoMin"], where: { canceladaEm: null }, order: [["inicioEm", "ASC"]], transaction,
  include: { model: Participacao, as: "participacoes", attributes: [], required: true, where: { contaId, situacao: MARCADAS } },
});
const formato = ({ preferencias }, missoes) => ({
  bloqueados: preferencias.bloqueados ?? [], dias: preferencias.dias ?? [],
  missoes: missoes.map((m) => ({ id: m.id, role: m.funcao, date: m.dia, start: m.inicioMin / 60, hours: m.duracaoMin / 60 })),
});
export const verAgenda = async (conta) => formato(conta, await missoesMarcadas(conta.id));

/** Recebe a lista inteira, como a tela guarda. Só os dias novos são conferidos: os antigos são o histórico da pessoa. */
export const salvarAgenda = ({ id }, { bloqueados, dias }) => sequelize.transaction(async (transaction) => {
  const conta = await Conta.findByPk(id, { lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  const missoes = await missoesMarcadas(id, transaction);
  if (bloqueados) {
    const antes = new Set(conta.preferencias.bloqueados);
    const novos = bloqueados.filter((d) => !antes.has(d));
    const hoje = diaEm(agora());
    if (novos.some((d) => d < hoje)) throw naoPermitido("dia-passado", "Escolha hoje ou um dia à frente.", { campo: "bloqueados" });
    const ocupados = [...new Set(missoes.map((m) => m.dia))].filter((d) => novos.includes(d));
    // `dias` diz quais tirar: a tela marca o resto do período sem perguntar de novo.
    if (ocupados.length) throw naoPermitido("dia-com-missao", ocupados.length === 1 ? `Você tem missão neste dia: ${diaCurto(ocupados[0], hoje)}. Cancele antes em Missões.` : "Você tem missão em alguns destes dias. Cancele antes em Missões.", { campo: "bloqueados", dias: ocupados });
  }
  await conta.update({ preferencias: { ...conta.preferencias, ...(bloqueados && { bloqueados }), ...(dias && { dias }) } }, { transaction });
  await mudou({ conta: id }, transaction);
  return formato(conta, missoes);
});
