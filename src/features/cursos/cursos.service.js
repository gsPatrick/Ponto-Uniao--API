import { funcao } from "../../config/funcoes.js";
import { CursoFeito, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { mudou } from "../avisos/avisar.service.js";
import { comoTexto, turmasPara } from "../turmas/turmas.service.js";
import { concluirNoApp, jaFez } from "./liberar.service.js";
import { exigirAulas, feitasDe } from "./aulas.service.js";
import { ehPresencial, resumoDoCurso } from "../../config/conteudo/cursos.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";

/** `pelaCarteira`: a função abriu pela carteira de trabalho, sem o curso. naTurma: concluiu em uma turma presencial.
 * role: é o curso de uma função. libera: sem ele, a função não abre. */
export async function listarCursos(conta) {
  const [{ cursos }, turmas] = await Promise.all([conteudoAtual(), turmasPara(conta)]);
  const feitos = conta.tipo === "autonomo" ? await CursoFeito.findAll({ where: { contaId: conta.id } }) : [];
  const aulas = conta.tipo === "autonomo" ? await feitasDe(conta.id) : [];
  const quando = new Map(feitos.filter((f) => f.origem !== "carteira").map((f) => [f.curso, f.em]));
  return { itens: cursos.map((c) => ({ ...resumoDoCurso(c), aulasFeitas: aulas.filter((a) => a.curso === c.id).map((a) => a.aula), role: !!funcao(c.id), libera: !!funcao(c.id)?.curso, feito: quando.has(c.id), em: quando.get(c.id) ?? null, naTurma: feitos.some((f) => f.curso === c.id && f.origem === "turma"), pelaEquipe: feitos.some((f) => f.curso === c.id && f.origem === "equipe"), pelaCarteira: feitos.some((f) => f.curso === c.id && f.origem === "carteira") })), turmas, presenciais: turmas.filter((t) => !t.canceled && !t.over).map(comoTexto), trainings: feitos.map((f) => f.curso), total: cursos.length };
}
/** A função está aberta para reserva nova agora? Sim se não pede curso, se a pessoa fez o curso ou se a carteira dela está aceita. */
export async function funcaoLiberada(contaId, id, transaction) {
  const f = funcao(id);
  return !!f && (!f.curso || (await CursoFeito.count({ where: { contaId, curso: id }, transaction })) > 0);
}
/** Vale a primeira vez: repetir, ou chegar atrasado pela fila, não muda a data. */
export async function concluirCurso(conta, id, feito) {
  const curso = (await conteudoAtual()).cursos.find((c) => c.id === id);
  if (!curso) throw naoExiste("Este curso não existe.");
  await sequelize.transaction(async (transaction) => {
    if (ehPresencial(curso) && await jaFez(conta.id, id, transaction)) return;
    await exigirAulas(conta.id, curso, transaction);
    await concluirNoApp(conta.id, curso, feito.em, transaction);
    await mudou({ conta: conta.id }, transaction);
  });
  const { itens, trainings } = await listarCursos(conta);
  return { curso: itens.find((c) => c.id === id), trainings };
}
