import { funcao } from "../../config/funcoes.js";
import { CursoFeito, sequelize } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { mudou } from "../avisos/avisar.service.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";

/** role: é o curso de uma função. libera: sem ele, a função não abre. */
export async function listarCursos(conta) {
  const { cursos } = await conteudoAtual();
  const feitos = conta.tipo === "autonomo" ? await CursoFeito.findAll({ where: { contaId: conta.id } }) : [];
  const quando = new Map(feitos.map((f) => [f.curso, f.em]));
  return { itens: cursos.map((c) => ({ ...c, role: !!funcao(c.id), libera: !!funcao(c.id)?.curso, feito: quando.has(c.id), em: quando.get(c.id) ?? null })), trainings: feitos.map((f) => f.curso), total: cursos.length };
}
/** Vale a primeira vez: repetir, ou chegar atrasado pela fila, não muda a data. */
export async function concluirCurso(conta, id, feito) {
  if (!(await conteudoAtual()).cursos.some((c) => c.id === id)) throw naoExiste("Este curso não existe.");
  await sequelize.transaction(async (transaction) => {
    await CursoFeito.bulkCreate([{ contaId: conta.id, curso: id, em: feito.em }], { ignoreDuplicates: true, transaction });
    await mudou({ conta: conta.id }, transaction);
  });
  const { itens, trainings } = await listarCursos(conta);
  return { curso: itens.find((c) => c.id === id), trainings };
}
