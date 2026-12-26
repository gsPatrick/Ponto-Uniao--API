/** Dados de uso, só de quem ligou "Ajudar a melhorar o aplicativo": uma contagem por dia, tela e aparelho. Não há coluna de conta, sessão ou IP, de propósito. */
export async function up(sql) {
  await sql(`CREATE TABLE usos (dia date NOT NULL, area text NOT NULL CHECK (area IN ('autonomo','empresa')), tela text NOT NULL, aparelho text NOT NULL CHECK (aparelho IN ('celular','tablet','computador')),
    instalado boolean NOT NULL, n int NOT NULL DEFAULT 1 CHECK (n > 0), PRIMARY KEY (dia, area, tela, aparelho, instalado))`);
}
export async function down(sql) { await sql("DROP TABLE usos"); }
