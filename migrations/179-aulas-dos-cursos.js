/**
 * Cursos com aulas de leitura, vídeo e arquivo.
 *   aulas_feitas     até onde cada pessoa foi em cada curso
 *   arquivos_partes  o vídeo chega e é guardado em pedaços: cada um tem o próprio conteúdo no armazenamento, com o id daqui
 * O gatilho é o dos arquivos: pedaço apagado fica anotado, e a limpeza tira o conteúdo do armazenamento.
 */
export async function up(sql) {
  await sql(`CREATE TABLE aulas_feitas (
    conta_id uuid NOT NULL REFERENCES contas(id) ON DELETE CASCADE,
    curso text NOT NULL, aula text NOT NULL, em timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (conta_id, curso, aula)
  )`);
  await sql(`CREATE TABLE arquivos_partes (
    id uuid PRIMARY KEY,
    arquivo_id uuid NOT NULL REFERENCES arquivos(id) ON DELETE CASCADE,
    n integer NOT NULL CHECK (n >= 0), tamanho integer NOT NULL CHECK (tamanho > 0),
    UNIQUE (arquivo_id, n)
  )`);
  await sql("CREATE TRIGGER partes_apagadas AFTER DELETE ON arquivos_partes FOR EACH ROW EXECUTE FUNCTION anotar_arquivo_apagado()");
}
export async function down(sql) { await sql("DELETE FROM arquivos WHERE papel LIKE 'curso:%'"); await sql("DROP TABLE arquivos_partes"); await sql("DROP TABLE aulas_feitas"); }
