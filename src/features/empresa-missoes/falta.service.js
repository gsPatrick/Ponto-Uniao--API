import { QueryTypes } from "sequelize";
import { FALTAS_JANELA_DIAS, SUSPENSAO_DIAS } from "../../config/regras.js";
import { Suspensao, sequelize } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, somarDias } from "../../utils/tempo.js";
import { avisar } from "../avisos/avisar.service.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";
import { devolver, exigir, mudar } from "../participacao/participacao.service.js";
import { autor, naPessoa, porPessoa } from "./agir.service.js";

/** Conta as faltas dos últimos 30 dias, esta inclusive, em qualquer empresa. */
async function suspender(p, hoje, transaction) {
  // Duas lojas registrando falta da mesma pessoa juntas: a segunda espera, e conta a primeira.
  await sequelize.query("SELECT pg_advisory_xact_lock(hashtext(:chave))", { replacements: { chave: `falta:${p.contaId}` }, type: QueryTypes.SELECT, transaction });
  const [{ faltas }] = await sequelize.query("SELECT count(*) AS faltas FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.conta_id = :conta AND p.situacao = 'falta' AND m.dia >= :desde", { replacements: { conta: p.contaId, desde: somarDias(hoje, -FALTAS_JANELA_DIAS) }, type: QueryTypes.SELECT, transaction });
  const dias = SUSPENSAO_DIAS[Math.min(faltas, SUSPENSAO_DIAS.length) - 1];
  await Suspensao.create({ contaId: p.contaId, participacaoId: p.id, desde: hoje, ate: somarDias(hoje, dias) }, { transaction });
  return dias;
}
/** `ate` é o dia em que a pessoa volta a reservar. Serve à loja e à equipe do Ponto União. */
export async function registrarFalta(missao, p, { por, porNome, feito, acao = "falta", quem = "A loja", antes = p.situacao }, transaction) {
  const h = await mudar(p, { situacao: "falta", antes }, { por, acao, feito }, transaction);
  await devolver(missao, porPessoa(missao), "Falta", { chave: `falta:${h.id}`, por: porNome, participacaoId: p.id }, transaction);
  const dias = await suspender(p, diaEm(agora(), missao.fuso), transaction);
  await avisar({ conta: p.contaId, tipo: "evento", titulo: `${quem} registrou sua falta`, texto: resumoMissao(missao, `Suas reservas ficam suspensas por ${dias} dias. Você pode justificar.`), missao: missao.id, chave: `falta:${h.id}` }, transaction);
}
export const marcarFalta = (gestor, alvo, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["reservada", "confirmada"], "Só dá para registrar falta de quem reservou e não entrou.");
  if (feito.em < missao.inicioEm) throw naoPermitido("nao-comecou", "Espere a hora de começar para registrar a falta.");
  // Quem avisou o atraso tem até a hora que disse.
  if (feito.em.getTime() < missao.inicioEm.getTime() + (p.atrasoMin || 0) * 6e4) throw naoPermitido("atraso-avisado", `A pessoa avisou que chega ${p.atrasoMin} minutos depois. Espere até lá.`);
  await registrarFalta(missao, p, { ...autor(gestor), feito }, transaction);
});
/** Desfazer cobra de novo mesmo sem saldo: a pessoa não pode ficar com a falta por causa do dinheiro da loja. */
export const desfazerFalta = (gestor, alvo, feito) => naPessoa(gestor, alvo, async (missao, p, transaction) => {
  exigir(p, ["falta"], "Esta pessoa não tem falta para desfazer.");
  const h = await mudar(p, { situacao: p.antes || "confirmada", antes: null }, { ...autor(gestor), acao: "falta.desfazer", feito }, transaction);
  await devolver(missao, -porPessoa(missao), "Falta desfeita", { chave: `falta:${h.id}`, por: gestor.nome, participacaoId: p.id, podeFaltar: true }, transaction);
  // Só a suspensão desta falta termina. A de outra missão continua valendo.
  await Suspensao.update({ encerradaEm: agora(), encerradaMotivo: "desfeita" }, { where: { participacaoId: p.id, encerradaEm: null }, transaction });
  const outra = await Suspensao.findOne({ where: { contaId: p.contaId, encerradaEm: null }, order: [["ate", "DESC"]], transaction });
  const continua = outra && outra.ate > diaEm(agora(), missao.fuso);
  await avisar({ conta: p.contaId, tipo: "evento", titulo: "A loja desfez a falta", texto: resumoMissao(missao, continua ? "A suspensão de outra falta continua." : "Suas reservas foram liberadas."), missao: missao.id, chave: `falta:${h.id}` }, transaction);
});
