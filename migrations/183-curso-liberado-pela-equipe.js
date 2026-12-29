/**
 * `origem = 'equipe'` em cursos_feitos: o treinamento foi dado fora de uma turma, e a equipe confirmou na ficha da pessoa. E os dois avisos novos dos cursos, em `avisos`.
 * O que a equipe já trocou continua valendo. Desfazer fecha as funções abertas assim e não tira os textos: versão de conteúdo não some, e o código antigo ignora o que não conhece.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const trocar = (sql, origens) => sql(`ALTER TABLE cursos_feitos DROP CONSTRAINT cursos_feitos_origem_check, ADD CONSTRAINT cursos_feitos_origem_check CHECK (origem IN (${origens.map((o) => `'${o}'`).join(", ")}))`);
const CANAIS = { sino: true, celular: true, email: true };
const NOVOS = {
  "turma-falta-app": { titulo: "Falta a parte do aplicativo", texto: "{turma}. A sua presença está confirmada. Agora conclua o curso {curso} no aplicativo.", botao: "Ver", ...CANAIS },
  "curso-liberado": { titulo: "Treinamento confirmado", texto: "{curso}. Já está no seu perfil.", botao: "Ver", ...CANAIS },
};
export async function up(sql) {
  await trocar(sql, ["curso", "carteira", "turma", "equipe"]);
  const avisos = (await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'avisos' AND inicial ORDER BY versao DESC LIMIT 1"))[0][0].valor;
  if (!avisos["curso-liberado"]) await gravarInicial(sql, "avisos", { ...avisos, ...NOVOS }, "Entraram os avisos do treinamento presencial");
}
export async function down(sql) { await sql("DELETE FROM cursos_feitos WHERE origem = 'equipe'"); await trocar(sql, ["curso", "carteira", "turma"]); }
