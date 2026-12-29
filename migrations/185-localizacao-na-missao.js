/**
 * Pedido do cliente em 29/12/2026: a equipe vê onde a pessoa está enquanto ela faz a missão.
 * posicoes_missao: no máximo três linhas por participação (entrada, última durante a missão, saída). Não é um trajeto.
 * A política de privacidade passa a contar isso e sobe para a versão 0.3: todos aceitam de novo ao entrar.
 * Se a equipe já escreveu os próprios textos legais, eles ficam como estão.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const VERSAO = "0.3", DATA = "29 de dezembro de 2026";
const MUDANCAS = {
  autonomo: [["Localização durante a missão", "{localizacao_missao}"]],
  empresa: [["Localização de quem trabalha", "A política de privacidade explica como ela é usada durante a missão."]],
};
const DE = "A localização serve para mostrar missões perto de você e, se necessário, confirmar a chegada. O aparelho pede a sua permissão antes.";
const PARA = "A localização serve para mostrar missões perto de você. {localizacao_missao} O aparelho pede a sua permissão antes.";
const DADO = "{localizacao_dado}", DEPOIS_DE = "missões, horários de entrada e saída, faltas, avaliações e treinamentos;";
const iniciais = async (sql) => (await sql("SELECT valor, inicial FROM conteudos_versoes WHERE chave = 'legal' ORDER BY versao DESC"))[0];

export async function up(sql) {
  await sql(`CREATE TABLE posicoes_missao (
    participacao_id uuid NOT NULL REFERENCES participacoes ON DELETE CASCADE,
    momento text NOT NULL CHECK (momento IN ('entrada','durante','saida')),
    latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    precisao double precision, km double precision, em timestamptz NOT NULL,
    PRIMARY KEY (participacao_id, momento))`);
  await sql("CREATE INDEX posicoes_missao_em ON posicoes_missao (em)");
  const [atual] = await iniciais(sql);
  if (!atual.inicial || atual.valor.versao === VERSAO) return;
  const novo = structuredClone(atual.valor), partes = novo.textos.privacidade.sections;
  const corpo = (id) => partes.find((s) => s.id === id).body;
  const onde = corpo("sensiveis").indexOf(DE), lista = corpo("dados").find((b) => Array.isArray(b) && b.includes(DEPOIS_DE));
  if (onde < 0 || !lista) throw new Error("O texto inicial de privacidade mudou: confira a troca desta migração.");
  corpo("sensiveis")[onde] = PARA;
  lista.splice(lista.indexOf(DEPOIS_DE) + 1, 0, DADO);
  await gravarInicial(sql, "legal", { ...novo, versao: VERSAO, data: DATA, mudancas: MUDANCAS }, "A política conta como a localização é usada na missão");
}
export async function down(sql) {
  const [atual, ...velhos] = await iniciais(sql);
  if (atual.inicial && atual.valor.versao === VERSAO) await gravarInicial(sql, "legal", velhos.find((v) => v.inicial && v.valor.versao !== VERSAO).valor, "Volta ao texto de antes da migração");
  await sql("DROP TABLE posicoes_missao");
}
