/**
 * Pedidos do cliente em 28/12/2026.
 * camisetas: "Já tenho a camiseta". A pessoa envia uma foto (modo `foto`, estado `analise`), e a equipe aprova.
 * opcoes.lembretes: o que toda missão avisa. avisos: a resposta da foto.
 * Regras, em uma versão nova: missão de até 10 horas, suspensão de 1, 3 e 5 dias que trava a antecipação, e curso em todas as funções. Só troca o que a equipe ainda não mudou, e o que já foi reservado segue a versão dele.
 * Desfazer não tira textos nem regras: versão não some.
 */
import { gravarInicial, json } from "../src/utils/conteudo-inicial.js";

const CANAIS = { sino: true, celular: true, email: true, botao: "Ver camiseta" };
const AVISOS = {
  "camiseta-foto-aprovada": { titulo: "Sua camiseta foi aprovada", texto: "Você já pode reservar missões. Use a camiseta quando for trabalhar.", ...CANAIS },
  "camiseta-foto-recusada": { titulo: "A foto da camiseta não foi aceita", texto: "Veja o motivo em Camiseta e envie outra foto.", ...CANAIS },
};
const LEMBRETES = [["comida", "Leve a sua comida. A loja não oferece refeição."], ["transporte", "O transporte é por sua conta."], ["camiseta", "Use a camiseta do Ponto União."], ["epi", "Use bota de segurança. Sem ela, não entra no depósito."]].map(([id, nome]) => ({ id, nome, ligado: true }));
const REGRAS = [["HORAS_MAX", 8, 10], ["SUSPENSAO_DIAS", [1, 3, 7], [1, 3, 5]], ["SUSPENSAO_SEM_ANTECIPAR", false, true]];
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const inicial = async (sql, chave) => (await sql(`SELECT valor FROM conteudos_versoes WHERE chave = '${chave}' AND inicial ORDER BY versao DESC LIMIT 1`))[0][0].valor;
const ESTADOS = "'pedida','separada','pronta','entregue','cancelada','recusada'";
const travas = async (sql, estados, modos) => {
  await sql("ALTER TABLE camisetas DROP CONSTRAINT camisetas_estado_check, DROP CONSTRAINT camisetas_modo_check");
  await sql(`ALTER TABLE camisetas ADD CONSTRAINT camisetas_estado_check CHECK (estado IN (${estados})), ADD CONSTRAINT camisetas_modo_check CHECK (modo IN (${modos}))`);
};
export async function up(sql) {
  await sql("ALTER TABLE camisetas ADD COLUMN arquivo_id uuid REFERENCES arquivos ON DELETE SET NULL");
  await travas(sql, `${ESTADOS},'analise'`, "'retirada','entrega','foto'");
  const avisos = await inicial(sql, "avisos");
  if (!avisos["camiseta-foto-aprovada"]) await gravarInicial(sql, "avisos", { ...avisos, ...AVISOS }, "Entraram os avisos da foto da camiseta");
  const opcoes = await inicial(sql, "opcoes");
  if (!opcoes.lembretes) {
    await gravarInicial(sql, "opcoes", { ...opcoes, lembretes: LEMBRETES }, "Entraram os avisos de toda missão");
    const [[agora]] = await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'opcoes' ORDER BY versao DESC LIMIT 1"); // a lista que a equipe trocou também ganha
    if (!agora.valor.lembretes) await sql(`INSERT INTO conteudos_versoes (versao, chave, valor, motivo) SELECT max(versao) + 1, 'opcoes', ${json({ ...agora.valor, lembretes: LEMBRETES })}, 'Entraram os avisos de toda missão' FROM conteudos_versoes`);
  }
  const [[{ versao, valores }]] = await sql("SELECT versao, valores FROM regras_versoes ORDER BY versao DESC LIMIT 1"), novos = structuredClone(valores), mudancas = [];
  for (const [regra, antes, depois] of REGRAS) if (igual(valores[regra] ?? false, antes)) { novos[regra] = depois; mudancas.push({ regra, antes, depois }); }
  for (const f of novos.FUNCOES ?? []) if (f.curso === undefined) { const antes = { ...f }; f.curso = true; mudancas.push({ regra: "FUNCOES", item: f.id, antes, depois: { ...f } }); }
  if (mudancas.length) await sql(`INSERT INTO regras_versoes (versao, valores, mudancas, por_nome, motivo) VALUES (${versao + 1}, ${json(novos)}, ${json(mudancas)}, 'Ponto União', 'Pedidos do cliente em 28/12/2026')`);
}
export async function down(sql) {
  await sql("DELETE FROM camisetas WHERE modo = 'foto'");
  await travas(sql, ESTADOS, "'retirada','entrega'");
  await sql("ALTER TABLE camisetas DROP COLUMN arquivo_id");
}
