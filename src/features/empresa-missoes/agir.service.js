/** A loja agindo em uma missão dela: confere empresa e unidade, trava e devolve a missão atualizada. */
import { noAlcance, pode } from "../../middlewares/perfil.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { combinado } from "../../utils/horas.js";
import { custoDe } from "../../utils/taxa.js";
import { paraEmpresa } from "../participacao/missao-formato.service.js";
import { acharPessoa, comMissao } from "../participacao/participacao.service.js";
import { regrasDe } from "../regras/regras.service.js";

const MIN = 6e4;
/** Quem não cuida das horas acompanha a equipe, mas não recebe o código da entrada. */
export function paraGestor(m, gestor, { resumida = false } = {}) {
  const { code, notes, address, ...missao } = paraEmpresa(m);
  return { ...missao, ...(!resumida && { notes, address }), ...(pode(gestor, "horas") && { code }) };
}
export const conferirDona = (gestor, missao) => {
  if (missao?.empresaId !== gestor.empresaId) throw naoExiste("Não encontramos esta missão.");
  noAlcance(gestor, missao.unidadeId);
};
export const naMissao = (gestor, id, fn) => comMissao(id, async (missao, transaction) => {
  conferirDona(gestor, missao);
  if (missao.canceladaEm) throw naoPermitido("missao-cancelada", "Esta missão foi cancelada.");
  await fn(missao, transaction);
  return paraGestor(missao, gestor);
});
export const naPessoa = (gestor, { id, pessoa }, fn) => naMissao(gestor, id, (missao, transaction) => fn(missao, acharPessoa(missao, pessoa), transaction));
export const autor = (gestor) => ({ por: gestor.contaId, porNome: gestor.nome });

/** O que um lugar custa à empresa, com a taxa. */
export const porPessoa = (missao) => custoDe(missao, missao.duracaoMin);
export const comecou = (missao, em) => em >= missao.inicioEm;
export const acabou = (missao, em) => em >= missao.fimEm;
/** A loja libera a entrada, pela regra da missão, desde que o check-in abre até o fim da missão. */
export const entradaAberta = (missao, em) => em.getTime() >= missao.inicioEm.getTime() - regrasDe(missao.regraVersao, missao.funcao).ENTRADA_ANTES_MIN * MIN && !acabou(missao, em);
/** Passou da hora de sair e não há check-out. */
export const semSaida = (missao, p, em) => p.situacao === "presente" && em.getTime() >= missao.inicioEm.getTime() + (combinado(missao, p) + regrasDe(missao.regraVersao, missao.funcao).SAIDA_ATE_MIN) * MIN;
