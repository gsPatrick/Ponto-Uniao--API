/** Quem recebe o quê, por onde e quando. Sem banco: só as regras. */
import { AVISOS } from "../../config/conteudo/avisos.js";
import { regra } from "../../config/regras.js";
import { PODERES } from "../../middlewares/perfil.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, instante, momentoEm, somarDias } from "../../utils/tempo.js";
import { PADROES, TIPOS } from "./avisos.constants.js";

/** A pessoa quer este aviso no sino? O obrigatório fica sempre: segurança, dinheiro e dados pessoais. `escolha`: a de Configurações, se houver. */
export const querNoSino = (prefs, modelo, escolha) => !!AVISOS[modelo]?.fixo || (prefs.canalApp && (!escolha || !!prefs[escolha]));
export const comPadroes = (preferencias) => ({ ...PADROES, ...preferencias });
/** Tipo que ninguém previu vale como "evento": é melhor avisar do que perder. */
export const tipoDe = (area, tipo) => TIPOS[area]?.[tipo] ?? TIPOS.autonomo.evento;
export const querReceber = (area, tipo, prefs) => { const { escolha } = tipoDe(area, tipo); return !escolha || !!prefs[escolha]; };

/** Aviso atrasado confunde mais do que ajuda. O prazo é a regra `AVISO_VALE_H`; `horas` em TIPOS é de aviso que só serve na hora. `folga`: quem esperou o "Não perturbe" acabar ganha mais um dia. */
export function velho(area, evento, { folga = false } = {}) {
  const { horas = regra.AVISO_VALE_H, urgente } = tipoDe(area, evento.tipo);
  return agora() - evento.em > (horas + (folga && !urgente ? 24 : 0)) * 36e5;
}

/** Permissões que o papel tem, para filtrar no banco. */
export const poderesDe = (gestor) => PODERES[gestor.papel];
/** O gestor vê este aviso da empresa? O de uma unidade só vê os da dela. */
export const gestorVe = (g, { empresaId, unidadeId, permissao, tipo }) => {
  const pede = permissao || (tipo && TIPOS.empresa[tipo]?.permissao);
  return g.empresaId === empresaId && (!g.unidadeId || g.unidadeId === unidadeId) && (!pede || PODERES[g.papel].includes(pede));
};

/** A faixa pode virar a noite (22 às 7). */
const dentroDoSilencio = (p, hora) => { const [de, ate] = [Number(p.silencioDe), Number(p.silencioAte)]; return !!p.silencio && (de <= ate ? hora >= de && hora < ate : hora >= de || hora < ate); };
/** Quando pode sair: agora, ou no fim do "Não perturbe" de quem lê. Missão do dia não espera. */
export function quandoSai(area, tipo, prefs, momento, fuso) {
  const hora = Number(momentoEm(momento, fuso).slice(11, 13));
  if (tipoDe(area, tipo).urgente || !dentroDoSilencio(prefs, hora)) return momento;
  const [dia, fim] = [diaEm(momento, fuso), Number(prefs.silencioAte)];
  return instante(hora < fim ? dia : somarDias(dia, 1), fim * 60, fuso);
}
