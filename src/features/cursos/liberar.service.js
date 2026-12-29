/** Como cada curso abre a função: `way` do curso, que a equipe escolhe em Sistema. Quem já tinha aberto continua, mesmo que a equipe mude depois. */
import { MODO } from "../../config/conteudo/cursos.js";
import { AulaFeita, Auditoria, Autonomo, CursoFeito, sequelize, Turma, TurmaInscricao } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { avisar, mudou } from "../avisos/avisar.service.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";
import { carteiraValida, liberarDaCarteira } from "./carteira.service.js";

/** No curso que pede os dois, a aula que marca a parte do aplicativo como pronta. Não é uma aula de verdade. */
export const PARTE_DO_APP = "*";
/** Valem como curso feito, e não só como experiência comprovada. */
export const FEITO = ["curso", "turma", "equipe"];
export const cursoAgora = async (id, transaction) => (await conteudoAgora("cursos", transaction)).valor.find((c) => c.id === id);
export const jaFez = async (contaId, curso, transaction) => (await CursoFeito.count({ where: { contaId, curso, origem: FEITO }, transaction })) > 0;
/** Vale a primeira vez. `troca`: as origens que passam a valer por esta. */
async function gravar(contaId, curso, dados, transaction, troca = ["carteira"]) {
  await CursoFeito.bulkCreate([{ contaId, curso, ...dados }], { ignoreDuplicates: true, transaction });
  await CursoFeito.update({ turmaId: null, ...dados }, { where: { contaId, curso, origem: troca }, transaction });
}
const turmaConcluida = (contaId, curso, transaction) => TurmaInscricao.findOne({ where: { contaId, situacao: "concluiu" }, include: { model: Turma, as: "turma", required: true, where: { curso } }, order: [["marcadaEm", "ASC"]], transaction });

/** A pessoa concluiu a parte do aplicativo. */
export async function concluirNoApp(contaId, curso, em, transaction) {
  if (curso.way === MODO.presencial) throw naoPermitido("so-presencial", "Este treinamento é presencial. Veja as turmas em Cursos, Presenciais.");
  if (curso.way !== MODO.ambos) return gravar(contaId, curso.id, { origem: "curso", em }, transaction, ["carteira", "turma"]);
  await AulaFeita.bulkCreate([{ contaId, curso: curso.id, aula: PARTE_DO_APP, em }], { ignoreDuplicates: true, transaction });
  const t = await turmaConcluida(contaId, curso.id, transaction);
  if (t) await gravar(contaId, curso.id, { origem: "turma", turmaId: t.turmaId, em }, transaction);
}
/** A equipe confirmou que a pessoa concluiu a turma. Devolve se a função abriu: no curso que pede os dois, falta a parte do aplicativo. */
export async function concluirNaTurma(turma, contaId, transaction) {
  const curso = await cursoAgora(turma.curso, transaction);
  if (curso?.way === MODO.ambos && !(await jaFez(contaId, turma.curso, transaction)) && !(await AulaFeita.count({ where: { contaId, curso: turma.curso, aula: PARTE_DO_APP }, transaction }))) return false;
  await gravar(contaId, turma.curso, { origem: "turma", turmaId: turma.id, em: agora() }, transaction);
  return true;
}
/** Treinamento dado fora de uma turma, na empresa ou com a equipe. Desmarcar fecha só para reserva nova; a carteira aceita volta a valer. */
export const marcarCurso = (equipe, contaId, { curso: id, feito }, ip) => sequelize.transaction(async (transaction) => {
  const a = await Autonomo.findByPk(contaId, { lock: true, transaction });
  if (!a) throw naoExiste("Não encontramos esta conta.");
  const curso = await cursoAgora(id, transaction);
  if (!curso) throw naoExiste("Este curso não existe.");
  if ((await jaFez(contaId, id, transaction)) !== feito) {
    if (feito) await gravar(contaId, id, { origem: "equipe", em: agora() }, transaction);
    else {
      await CursoFeito.destroy({ where: { contaId, curso: id, origem: FEITO }, transaction });
      await AulaFeita.destroy({ where: { contaId, curso: id }, transaction }); // para valer de novo, faz de novo
      await liberarDaCarteira(await carteiraValida(contaId, transaction), transaction);
    }
    await Auditoria.create({ contaId: equipe.id, acao: feito ? "curso.liberar" : "curso.fechar", alvo: contaId, detalhe: { curso: id, nome: curso.name }, ip }, { transaction });
    if (feito) await avisar({ conta: contaId, modelo: "curso-liberado", dados: { curso: curso.name } }, transaction);
    await mudou({ conta: contaId }, transaction);
  }
  return { id: contaId, cursos: await cursosDaPessoa(contaId, transaction) };
});
/** Para a ficha da equipe: todos os cursos, e como a pessoa conseguiu cada um. */
export async function cursosDaPessoa(contaId, transaction) {
  const { valor } = await conteudoAgora("cursos", transaction), feitos = await CursoFeito.findAll({ where: { contaId }, transaction, raw: true });
  return valor.map((c) => { const f = feitos.find((x) => x.curso === c.id); return { id: c.id, name: c.name, origem: f?.origem ?? null, em: f?.em ?? null }; });
}
