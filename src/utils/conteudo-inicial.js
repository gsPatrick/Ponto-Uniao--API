/**
 * Para migrações: põe em `conteudos_versoes` o valor inicial de uma chave nova, ou troca o inicial de uma que já existe.
 * O valor vai escrito na migração, e nunca importado do código: migração aplicada não muda.
 *   await gravarInicial(sql, "avisos", { ... })
 * O que a equipe já trocou continua valendo.
 */
const texto = (v) => `'${String(v).replaceAll("'", "''")}'`;
export const json = (v) => `${texto(JSON.stringify(v))}::jsonb`;
export async function gravarInicial(sql, chave, valor, motivo = "Valor inicial") {
  const [[atual]] = await sql(`SELECT versao, valor, inicial FROM conteudos_versoes WHERE chave = ${texto(chave)} ORDER BY versao DESC LIMIT 1`);
  await sql(`INSERT INTO conteudos_versoes (versao, chave, valor, inicial, motivo) SELECT coalesce(max(versao), 0) + 1, ${texto(chave)}, ${json(valor)}, true, ${texto(motivo)} FROM conteudos_versoes`);
  // A troca da equipe volta para cima: a mais nova é a que vale.
  if (atual && !atual.inicial) await sql(`INSERT INTO conteudos_versoes (versao, chave, valor, motivo) SELECT max(versao) + 1, ${texto(chave)}, ${json(atual.valor)}, 'Mantida quando o texto inicial mudou' FROM conteudos_versoes`);
}
/** A última versão daquela chave. */
const ultima = async (sql, chave) => (await sql(`SELECT versao, inicial FROM conteudos_versoes WHERE chave = ${texto(chave)} ORDER BY versao DESC LIMIT 1`))[0][0];
/** Os termos têm data e versão próprias: regravar os da equipe mudaria a versão que as pessoas aceitaram. */
const daEquipe = async (sql, chave) => chave === "legal" && !(await ultima(sql, chave))?.inicial;
/** Dentro do JSON, o trecho vem com as aspas escapadas. */
const emJson = (t) => JSON.stringify(t).slice(1, -1);
/** Os textos iniciais daquela chave, do mais novo ao mais antigo. */
const iniciais = async (sql, chave) => (await sql(`SELECT valor FROM conteudos_versoes WHERE chave = ${texto(chave)} AND inicial ORDER BY versao DESC`))[0].map((l) => JSON.stringify(l.valor));
/**
 * Para o `up`: troca frases do texto inicial. trocas: [[de, para]]. O que já está trocado fica como está, então desfazer e refazer funciona.
 * Frase que não é nem a de antes nem a de depois é erro: alguém mudou o texto inicial no meio.
 */
export async function trocarNoInicial(sql, chave, trocas, motivo) {
  if (await daEquipe(sql, chave)) return;
  const [atual] = await iniciais(sql, chave); let novo = atual;
  for (const [de, para] of trocas) {
    if (novo.includes(emJson(de))) novo = novo.replaceAll(emJson(de), emJson(para));
    else if (!novo.includes(emJson(para))) throw new Error(`O texto inicial de ${chave} mudou: confira a troca desta migração: ${de.slice(0, 40)}`);
  }
  if (novo !== atual) await gravarInicial(sql, chave, JSON.parse(novo), motivo);
}
/** Para o `down`: o texto inicial de antes volta como versão nova, porque versão não some. O que a equipe escreveu continua valendo. */
export async function voltarNoInicial(sql, chave, trocas) {
  if (await daEquipe(sql, chave)) return;
  const [atual, ...velhos] = await iniciais(sql, chave), deAntes = (t) => trocas.every(([de]) => t.includes(emJson(de)));
  if (deAntes(atual)) return;
  const antes = velhos.find(deAntes);
  if (!antes) throw new Error(`Não achei o texto de ${chave} de antes desta migração.`);
  await gravarInicial(sql, chave, JSON.parse(antes), "Volta ao texto de antes da migração");
}
