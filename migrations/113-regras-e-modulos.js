/**
 * conquistas_ganhas: quem já tinha a conquista quando a equipe subiu a meta.
 * guarda_meses: por quanto tempo guardar o registro de acesso, na regra do dia em que a conta foi excluída. 6 é o que valia para os que já existem.
 * Os textos iniciais do seguro e da política passam a usar {chaves}, para acompanhar as regras novas.
 */
import { trocarNoInicial, voltarNoInicial } from "../src/utils/conteudo-inicial.js";

const TROCAS = {
  legal: ["registros de acesso: pelo menos 6 meses, como pede o Marco Civil da Internet;", "registros de acesso: pelo menos {acesso_meses}, dentro do que pede o Marco Civil da Internet;"],
  seguro: ["De 2 horas antes do início até 2 horas depois do fim.", "{seguro_horas}"],
};
export async function up(sql) {
  await sql(`CREATE TABLE conquistas_ganhas (
    conta_id uuid NOT NULL REFERENCES contas (id) ON DELETE CASCADE, conquista text NOT NULL, regra_versao integer NOT NULL DEFAULT regra_atual() REFERENCES regras_versoes (versao), em timestamptz NOT NULL,
    PRIMARY KEY (conta_id, conquista))`);
  await sql("ALTER TABLE registros_acesso ADD COLUMN guarda_meses integer NOT NULL DEFAULT 6 CHECK (guarda_meses >= 6)");
  for (const [chave, troca] of Object.entries(TROCAS)) await trocarNoInicial(sql, chave, [troca], "O número passa a acompanhar a regra");
}
/** O texto de antes volta como versão nova: versão de conteúdo não some. */
export async function down(sql) {
  for (const [chave, troca] of Object.entries(TROCAS)) await voltarNoInicial(sql, chave, [troca]);
  await sql("ALTER TABLE registros_acesso DROP COLUMN guarda_meses");
  await sql("DROP TABLE conquistas_ganhas");
}
