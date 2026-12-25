/**
 * Como cada registro de dinheiro nasceu: `manual` (a equipe recebe e paga) ou `automatico` (pelo gateway). Ele termina do jeito que nasceu.
 * O que já existe é manual. Coluna nova com padrão não reescreve as linhas, então o livro (`movimentos`) continua sem mudar.
 * `provedor` vazio: o do ambiente, como sempre foi.
 */
const TABELAS = ["cobrancas", "movimentos", "missoes", "ganhos", "repasses"];
export async function up(sql) {
  for (const t of TABELAS) await sql(`ALTER TABLE ${t} ADD COLUMN modo text NOT NULL DEFAULT 'manual', ADD CONSTRAINT ${t}_modo CHECK (modo IN ('manual','automatico'))`);
  // Fatura é paga depois: no automático, a pessoa receberia com o dinheiro de outra empresa.
  await sql("ALTER TABLE missoes ADD CONSTRAINT missoes_automatica_paga_antes CHECK (modo = 'manual' OR paga_antes)");
  for (const t of ["cobrancas", "repasses"]) {
    await sql(`ALTER TABLE ${t} ADD COLUMN provedor text, ADD COLUMN credencial_id uuid REFERENCES credenciais_gateway,
      ADD CONSTRAINT ${t}_provedor CHECK (modo = 'manual' OR provedor IS NOT NULL), ADD CONSTRAINT ${t}_credencial CHECK (provedor IS DISTINCT FROM 'efi' OR (modo = 'automatico' AND credencial_id IS NOT NULL))`);
    await sql(`CREATE INDEX ${t}_credencial_aberta ON ${t} (credencial_id) WHERE credencial_id IS NOT NULL`);
  }
  await sql("ALTER TABLE cobrancas ADD CONSTRAINT cobrancas_fatura_manual CHECK (fatura_id IS NULL OR modo = 'manual')");
  // O dinheiro da missão sai e volta pela mesma parte do saldo, e a pessoa recebe por ela. O banco confere, para nenhum caminho esquecer.
  await sql(`CREATE FUNCTION modo_da_missao() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.missao_id IS NOT NULL AND NEW.modo <> (SELECT modo FROM missoes WHERE id = NEW.missao_id) THEN RAISE EXCEPTION 'modo-diferente da missão'; END IF;
    RETURN NEW; END $$`);
  for (const t of ["movimentos", "ganhos"]) await sql(`CREATE TRIGGER ${t}_modo_da_missao BEFORE INSERT ON ${t} FOR EACH ROW EXECUTE FUNCTION modo_da_missao()`);
  await sql(`CREATE FUNCTION modo_do_repasse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.modo <> (SELECT modo FROM repasses WHERE id = NEW.repasse_id) THEN RAISE EXCEPTION 'modo-diferente do repasse'; END IF;
    RETURN NEW; END $$`);
  await sql("CREATE TRIGGER ganhos_modo_do_repasse BEFORE UPDATE OF repasse_id ON ganhos FOR EACH ROW WHEN (NEW.repasse_id IS NOT NULL) EXECUTE FUNCTION modo_do_repasse()");
  await sql(`CREATE FUNCTION modo_nao_muda() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'o modo não muda depois de gravado'; END $$`);
  for (const t of ["cobrancas", "missoes", "ganhos", "repasses"]) await sql(`CREATE TRIGGER ${t}_modo_fixo BEFORE UPDATE OF modo ON ${t} FOR EACH ROW WHEN (NEW.modo <> OLD.modo) EXECUTE FUNCTION modo_nao_muda()`);
}
export async function down(sql) {
  const [linhas] = await sql(TABELAS.map((t) => `SELECT 1 FROM ${t} WHERE modo <> 'manual'`).join(" UNION ALL "));
  if (linhas.length) throw new Error("há registro automático: desfazer juntaria o dinheiro das duas partes");
  for (const t of ["cobrancas", "missoes", "ganhos", "repasses"]) await sql(`DROP TRIGGER ${t}_modo_fixo ON ${t}`);
  await sql("DROP TRIGGER ganhos_modo_do_repasse ON ganhos");
  for (const t of ["movimentos", "ganhos"]) await sql(`DROP TRIGGER ${t}_modo_da_missao ON ${t}`);
  for (const f of ["modo_nao_muda", "modo_do_repasse", "modo_da_missao"]) await sql(`DROP FUNCTION ${f}`);
  await sql("ALTER TABLE cobrancas DROP CONSTRAINT cobrancas_fatura_manual"); await sql("ALTER TABLE missoes DROP CONSTRAINT missoes_automatica_paga_antes");
  for (const t of ["cobrancas", "repasses"]) await sql(`ALTER TABLE ${t} DROP COLUMN provedor, DROP COLUMN credencial_id`);
  for (const t of TABELAS) await sql(`ALTER TABLE ${t} DROP COLUMN modo`);
}
