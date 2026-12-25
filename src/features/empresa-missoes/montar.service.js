/**
 * O que o servidor decide antes de publicar: unidade, valor, requisitos e horários.
 * `gerais` são as regras que valem para a missão que vai nascer (`regrasAgora`), nunca as da memória. As da função entram por cima aqui.
 */
import { noAlcance } from "../../middlewares/perfil.js";
import { Unidade } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { centavosDe } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { daFuncao, funcaoNaRegra } from "../regras/regras.service.js";
import { valorDaHora } from "./valor-da-hora.service.js";
import { taxaDe } from "../../utils/taxa.js";
import { diaEm, horaTexto, instante, mesDe, somarDias } from "../../utils/tempo.js";

export async function acharUnidade(gestor, id, opcoes) {
  noAlcance(gestor, id);
  const unidade = await Unidade.findOne({ where: { id, empresaId: gestor.empresaId, removidaEm: null }, ...opcoes });
  if (!unidade) throw naoExiste("Não encontramos esta unidade.");
  return unidade;
}
/** O que a empresa somou ao que a função já exige, com a maior das duas notas: a da função fica gravada na missão. null se nada. */
function requisitos(f, needs) {
  const { rating = 0, trainings = [], seal = "" } = needs ?? {};
  const limpo = { rating: Math.max(rating, f.nota ?? 0), trainings: trainings.filter((id) => !(f.curso && id === f.id)), seal: seal === f.conquista ? "" : seal };
  return limpo.rating || limpo.trainings.length || limpo.seal ? limpo : null;
}
/** O mês de hoje e os seguintes, até o limite da regra. */
function ultimoDia(hoje, meses) {
  const [ano, mes] = mesDe(hoje).split("-").map(Number);
  return somarDias(new Date(Date.UTC(ano, mes - 1 + meses, 1)).toISOString().slice(0, 10), -1);
}
export function montar(dados, unidade, gerais) {
  const f = funcaoNaRegra(gerais, dados.roleId), valores = daFuncao(gerais, dados.roleId);
  const valor = valorDaHora(f, valores, dados.rate === undefined ? null : Math.round(dados.rate * 100));
  const taxaPct = valores.TAXA_MISSAO_PCT;
  const valorHoraCentavos = Math.round((valor.centavos * (100 + dados.bonus)) / 100);
  const [inicioMin, duracaoMin] = [dados.start * 60, dados.hours * 60];
  const porPessoa = centavosDe(duracaoMin, valorHoraCentavos);
  const taxaPorPessoa = taxaDe(porPessoa, taxaPct);
  const dias = dados.days.map((dia) => {
    const inicioEm = instante(dia, inicioMin, unidade.fuso);
    return { dia, inicioEm, fimEm: new Date(inicioEm.getTime() + duracaoMin * 6e4) };
  });
  const lugares = dados.seats * dias.length;
  return { regras: valores, valor, valorHoraCentavos, inicioMin, duracaoMin, porPessoa, taxaPct, custoPorPessoa: porPessoa + taxaPorPessoa, dias, pessoas: porPessoa * lugares, taxa: taxaPorPessoa * lugares, total: (porPessoa + taxaPorPessoa) * lugares, needs: requisitos(f, dados.needs), ultimo: ultimoDia(diaEm(agora(), unidade.fuso), valores.MESES_A_FRENTE) };
}
/** Por que estes dias não servem; vazio se servem. */
export function erroDosDias({ dias, inicioMin, ultimo }, unidade) {
  const hoje = diaEm(agora(), unidade.fuso);
  if (dias.some((d) => d.dia > ultimo)) return `Dá para publicar até ${ultimo.split("-").reverse().join("/")}.`;
  const passou = dias.find((d) => d.inicioEm <= agora());
  if (!passou) return "";
  return passou.dia === hoje ? `Hoje às ${horaTexto(inicioMin)} já passou. Mude o horário ou tire o dia de hoje.` : "Um dos dias já passou. Tire ele da lista.";
}
