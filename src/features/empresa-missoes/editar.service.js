import { randomUUID } from "node:crypto";
import { Auditoria, Unidade } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { exigirEmpresaVerificada } from "../alertas/alertas.service.js";
import { avisarVarios } from "../avisos/avisar.service.js";
import { nomeDoMotivo } from "../conteudo/listas.service.js";
import { exigirProcuracao } from "../documentos/procuracao.service.js";
import { avisarQueAbriu } from "../missoes/vaga-aberta.service.js";
import { missaoEscrita } from "../participacao/missao-textos.service.js";
import { dentro, devolver } from "../participacao/participacao.service.js";
import { regrasDe } from "../regras/regras.service.js";
import { comecou, naMissao, porPessoa } from "./agir.service.js";

const antesDeComecar = (missao) => { if (comecou(missao, agora())) throw naoPermitido("ja-comecou", "Esta missão já começou. Agora não dá para mudar."); };

/** Só o que não muda o combinado com quem já reservou. */
export const editarMissao = (gestor, id, { seats, notes }, ip) => naMissao(gestor, id, async (missao, transaction) => {
  antesDeComecar(missao);
  const [antes, gente] = [missao.vagas, dentro(missao).length];
  if (seats !== undefined && seats < gente) throw naoPermitido("vagas", `${gente} ${gente === 1 ? "pessoa já reservou" : "pessoas já reservaram"}. Não dá para ter menos lugares.`, { campo: "seats" });
  const { VAGAS_MAX } = regrasDe(missao.regraVersao, missao.funcao); // as regras são as da publicação, inclusive para os lugares a mais
  if (seats > antes && seats > VAGAS_MAX) throw naoPermitido("vagas", `Até ${VAGAS_MAX} pessoas por missão.`, { campo: "seats" });
  if (seats > antes) {
    await Unidade.findByPk(missao.unidadeId, { attributes: ["id"], lock: true, transaction }); // a mesma fila de publicar, de marcar o alerta e de recusar a procuração
    await exigirEmpresaVerificada(missao.empresaId, transaction);
    await exigirProcuracao(gestor, transaction);
  }
  const diferenca = antes - (seats ?? antes);
  // A trava da missão já impede repetir: no segundo pedido igual, a diferença é zero.
  await devolver(missao, diferenca * porPessoa(missao), diferenca > 0 ? "Lugares retirados" : "Lugares a mais", { chave: `vagas:${randomUUID()}`, por: gestor.nome }, transaction);
  await missao.update({ ...(seats !== undefined && { vagas: seats }), ...(notes !== undefined && { notas: notes }) }, { transaction });
  await Auditoria.create({ contaId: gestor.contaId, acao: "missao.editar", alvo: id, detalhe: { de: antes, para: missao.vagas, recado: notes !== undefined }, ip }, { transaction });
  if (diferenca < 0 && gente >= antes) await avisarQueAbriu(missao, transaction);
});

/** O lugar de quem faltou ou foi barrado já voltou para o saldo: não volta duas vezes. */
const jaDevolvido = (p) => p.situacao === "falta" || p.negada?.stage === "certa";
/** `motivo`: um da lista `motivos.cancelamento`, pelo id ou pelo nome, ou o que a empresa escreveu em "Outro". É opcional e só a equipe lê: quem reservou recebe o aviso de sempre. */
export const cancelarMissao = (gestor, id, { motivo: pedido = "" } = {}, ip) => naMissao(gestor, id, async (missao, transaction) => {
  antesDeComecar(missao);
  const equipe = dentro(missao);
  if (equipe.some((p) => p.entradaEm)) throw naoPermitido("ja-comecou", "Já tem gente na loja para esta missão. Agora não dá para cancelar.");
  const motivo = pedido && await nomeDoMotivo("cancelamento", pedido, transaction);
  await devolver(missao, (missao.vagas - equipe.filter(jaDevolvido).length) * porPessoa(missao), "Missão cancelada", { chave: `cancelada:${id}`, por: gestor.nome }, transaction);
  await missao.update({ canceladaEm: agora(), canceladaMotivo: motivo }, { transaction });
  await Auditoria.create({ contaId: gestor.contaId, acao: "missao.cancelar", alvo: id, detalhe: { reservas: equipe.length, ...(motivo && { motivo }) }, ip }, { transaction });
  await avisarVarios(equipe.map((p) => ({ conta: p.contaId, modelo: "missao-cancelada", dados: { missao: missaoEscrita(missao) }, missao: id, chave: `cancelada:${p.id}` })), transaction);
});
