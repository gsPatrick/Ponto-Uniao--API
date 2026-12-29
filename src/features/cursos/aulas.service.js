/** As aulas de um curso e até onde a pessoa foi. */
import { AulaFeita, CursoFeito, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { FEITO } from "./liberar.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";

const cursoDe = async (id) => { const c = (await conteudoAtual()).cursos.find((x) => x.id === id); if (!c) throw naoExiste("Este curso não existe."); return c; };
export const feitasDe = async (contaId, curso, transaction) => (await AulaFeita.findAll({ where: { contaId, ...(curso && { curso }) }, transaction, raw: true }));
/** O curso inteiro, com o texto e os arquivos. A lista e /v1/config levam só o resumo. */
export async function verCurso(conta, id) {
  const curso = await cursoDe(id), [feitas, feito] = await Promise.all([feitasDe(conta.id, id), CursoFeito.count({ where: { contaId: conta.id, curso: id, origem: FEITO } })]);
  return { curso, feito: feito > 0, aulasFeitas: feitas.map((f) => f.aula) };
}
export async function concluirAula(conta, id, aula, feito) {
  if (!((await cursoDe(id)).lessons ?? []).some((l) => l.id === aula)) throw naoExiste("Esta aula não existe mais. Abra o curso de novo.");
  await sequelize.transaction(async (transaction) => {
    await AulaFeita.bulkCreate([{ contaId: conta.id, curso: id, aula, em: feito.em }], { ignoreDuplicates: true, transaction });
    await mudou({ conta: conta.id }, transaction);
  });
  return { aulasFeitas: (await feitasDe(conta.id, id)).map((f) => f.aula) };
}
/** Curso novo só conta com todas as aulas. Quem já tinha concluído não volta a dever quando a equipe põe mais uma. */
export async function exigirAulas(contaId, curso, transaction) {
  const aulas = curso.lessons ?? [];
  if (!aulas.length || await CursoFeito.count({ where: { contaId, curso: curso.id, origem: FEITO }, transaction })) return;
  const feitas = new Set((await feitasDe(contaId, curso.id, transaction)).map((f) => f.aula)), faltam = aulas.filter((l) => !feitas.has(l.id)).length;
  if (faltam) throw naoPermitido("faltam-aulas", faltam === 1 ? "Falta uma aula para concluir o curso." : `Faltam ${faltam} aulas para concluir o curso.`);
}
