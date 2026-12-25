/**
 * A Comunidade feita pelas pessoas: perfil de quem escolhe entrar, publicações e comentários, reações, bloqueios, denúncias e contestações.
 * Entram os valores iniciais de `comunidade` e os avisos novos. A troca que a equipe já fez nos avisos continua valendo.
 * Desfazer apaga o que as pessoas publicaram: as fotos vão para a lista do que sai do armazenamento.
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const COPIA = readFileSync(new URL("./130-comunidade.json", import.meta.url), "utf8"), SOMA = "28bb5473fd771acb";
if (createHash("sha256").update(COPIA).digest("hex").slice(0, 16) !== SOMA) throw new Error("130-comunidade.json mudou. Migração aplicada não muda: use gravarInicial em uma migração nova.");
const DATAS = "criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()";
export async function up(sql) {
  const { comunidade, avisos } = JSON.parse(COPIA);
  await gravarInicial(sql, "comunidade", comunidade);
  const [[{ valor }]] = await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'avisos' AND inicial ORDER BY versao DESC LIMIT 1");
  await gravarInicial(sql, "avisos", { ...valor, ...avisos }, "Avisos da Comunidade");
  const VERSAO = "conteudo_versao int NOT NULL DEFAULT conteudo_atual() REFERENCES conteudos_versoes (versao)";
  await sql(`CREATE TABLE comunidade_perfis (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conta_id uuid NOT NULL UNIQUE REFERENCES contas ON DELETE CASCADE, nome text NOT NULL, lugar text NOT NULL DEFAULT '', apresentacao text NOT NULL DEFAULT '',
    mostra jsonb NOT NULL DEFAULT '{}', situacao text NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo','fora','parado')), motivo text NOT NULL DEFAULT '', ${VERSAO}, ${DATAS})`);
  await sql(`CREATE TABLE comunidade_itens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, pai_id uuid REFERENCES comunidade_itens ON DELETE CASCADE, assunto text NOT NULL DEFAULT '', texto text NOT NULL,
    arquivo_id uuid REFERENCES arquivos ON DELETE SET NULL, situacao text NOT NULL CHECK (situacao IN ('analise','publicada','retirada')), motivo text NOT NULL DEFAULT '', publicado_em timestamptz, ${VERSAO}, ${DATAS},
    CHECK (situacao <> 'publicada' OR publicado_em IS NOT NULL), CHECK (pai_id IS NULL OR arquivo_id IS NULL))`);
  await sql("CREATE INDEX comunidade_itens_mural ON comunidade_itens (publicado_em DESC, id DESC) WHERE pai_id IS NULL AND situacao = 'publicada'");
  await sql("CREATE INDEX comunidade_itens_pai ON comunidade_itens (pai_id, criado_em) WHERE pai_id IS NOT NULL");
  await sql("CREATE INDEX comunidade_itens_conta ON comunidade_itens (conta_id, criado_em)");
  await sql("CREATE INDEX comunidade_itens_fila ON comunidade_itens (criado_em) WHERE situacao = 'analise'");
  await sql("CREATE INDEX comunidade_itens_arquivo ON comunidade_itens (arquivo_id) WHERE arquivo_id IS NOT NULL");
  await sql(`CREATE TABLE comunidade_reacoes (conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, item_id uuid NOT NULL REFERENCES comunidade_itens ON DELETE CASCADE, reacao text NOT NULL, PRIMARY KEY (item_id, conta_id))`);
  await sql("CREATE INDEX comunidade_reacoes_conta ON comunidade_reacoes (conta_id)");
  await sql(`CREATE TABLE comunidade_bloqueios (conta_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, alvo_id uuid NOT NULL REFERENCES contas ON DELETE CASCADE, em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (conta_id, alvo_id), CHECK (conta_id <> alvo_id))`);
  await sql("CREATE INDEX comunidade_bloqueios_alvo ON comunidade_bloqueios (alvo_id)");
  // Uma denúncia aberta por pessoa em cada coisa. Quem denunciou nunca aparece para o denunciado.
  await sql(`CREATE TABLE comunidade_denuncias (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conta_id uuid REFERENCES contas ON DELETE SET NULL, item_id uuid REFERENCES comunidade_itens ON DELETE CASCADE, perfil_id uuid REFERENCES comunidade_perfis ON DELETE CASCADE,
    motivo text NOT NULL, texto text NOT NULL DEFAULT '', situacao text NOT NULL DEFAULT 'aberta' CHECK (situacao IN ('aberta','procede','nao-procede')), ${VERSAO}, em timestamptz NOT NULL DEFAULT now(), CHECK ((item_id IS NULL) <> (perfil_id IS NULL)))`);
  await sql("CREATE UNIQUE INDEX comunidade_denuncias_item ON comunidade_denuncias (item_id, conta_id) WHERE situacao = 'aberta' AND item_id IS NOT NULL");
  await sql("CREATE UNIQUE INDEX comunidade_denuncias_perfil ON comunidade_denuncias (perfil_id, conta_id) WHERE situacao = 'aberta' AND perfil_id IS NOT NULL");
  await sql("CREATE INDEX comunidade_denuncias_conta ON comunidade_denuncias (conta_id)");
  await sql(`CREATE TABLE comunidade_contestacoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), item_id uuid UNIQUE REFERENCES comunidade_itens ON DELETE CASCADE, perfil_id uuid UNIQUE REFERENCES comunidade_perfis ON DELETE CASCADE, texto text NOT NULL,
    situacao text NOT NULL DEFAULT 'aberta' CHECK (situacao IN ('aberta','aceita','negada')), resposta text NOT NULL DEFAULT '', em timestamptz NOT NULL DEFAULT now(), CHECK ((item_id IS NULL) <> (perfil_id IS NULL)))`);
}
export async function down(sql) {
  for (const t of ["contestacoes", "denuncias", "bloqueios", "reacoes", "itens", "perfis"]) await sql(`DROP TABLE comunidade_${t}`);
  await sql("DELETE FROM arquivos WHERE papel LIKE 'comunidade:%'");
}
