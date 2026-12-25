/** O que o servidor decide antes de publicar: unidade, valor, requisitos e horários. */
import { funcao } from "../../config/funcoes.js";
import { MESES_A_FRENTE } from "../../config/regras.js";
import { noAlcance } from "../../middlewares/perfil.js";
import { Unidade } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { centavosDe } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, horaTexto, instante, mesDe, somarDias } from "../../utils/tempo.js";

export async function acharUnidade(gestor, id, opcoes) {
  noAlcance(gestor, id);
  const unidade = await Unidade.findOne({ where: { id, empresaId: gestor.empresaId, removidaEm: null }, ...opcoes });
  if (!unidade) throw naoExiste("Não encontramos esta unidade.");
  return unidade;
}
export const valorHora = (roleId, bonus) => Math.round((funcao(roleId).centavos * (100 + bonus)) / 100);
/** Só o que a empresa somou ao que a função já exige; null se nada. */
export function requisitos(roleId, needs) {
  if (!needs) return null;
  const f = funcao(roleId);
  const limpo = { rating: needs.rating, trainings: needs.trainings.filter((id) => !(f.curso && id === roleId)), seal: needs.seal === f.conquista ? "" : needs.seal };
  return limpo.rating || limpo.trainings.length || limpo.seal ? limpo : null;
}
/** O mês de hoje e os dois seguintes. */
export function ultimoDia(hoje) {
  const [ano, mes] = mesDe(hoje).split("-").map(Number);
  return somarDias(new Date(Date.UTC(ano, mes - 1 + MESES_A_FRENTE, 1)).toISOString().slice(0, 10), -1);
}
export function montar(dados, unidade) {
  const valorHoraCentavos = valorHora(dados.roleId, dados.bonus);
  const [inicioMin, duracaoMin] = [dados.start * 60, dados.hours * 60];
  const porPessoa = centavosDe(duracaoMin, valorHoraCentavos);
  const dias = dados.days.map((dia) => {
    const inicioEm = instante(dia, inicioMin, unidade.fuso);
    return { dia, inicioEm, fimEm: new Date(inicioEm.getTime() + duracaoMin * 6e4) };
  });
  return { valorHoraCentavos, inicioMin, duracaoMin, porPessoa, dias, total: porPessoa * dados.seats * dias.length, needs: requisitos(dados.roleId, dados.needs) };
}
/** Por que estes dias não servem; vazio se servem. */
export function erroDosDias({ dias, inicioMin }, unidade) {
  const hoje = diaEm(agora(), unidade.fuso);
  if (dias.some((d) => d.dia > ultimoDia(hoje))) return `Dá para publicar até ${ultimoDia(hoje).split("-").reverse().join("/")}.`;
  const passou = dias.find((d) => d.inicioEm <= agora());
  if (!passou) return "";
  return passou.dia === hoje ? `Hoje às ${horaTexto(inicioMin)} já passou. Mude o horário ou tire o dia de hoje.` : "Um dos dias já passou. Tire ele da lista.";
}
