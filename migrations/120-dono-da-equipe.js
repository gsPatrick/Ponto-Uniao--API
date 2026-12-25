/**
 * Dono da equipe: só ele mexe no dinheiro automático. O primeiro nasce no servidor, com `npm run equipe:dono`.
 * Depois que existe um, o banco não deixa ficar sem: tirar, desativar ou apagar o último é recusado, mesmo com dois pedidos juntos.
 */
export async function up(sql) {
  await sql("ALTER TABLE contas ADD COLUMN dono_equipe boolean NOT NULL DEFAULT false, ADD CONSTRAINT contas_dono_equipe CHECK (NOT dono_equipe OR tipo = 'equipe')");
  await sql("CREATE INDEX contas_donos ON contas (id) WHERE dono_equipe");
  // A trava faz fila, e a consulta depois dela já vê o que o outro gravou.
  await sql(`CREATE FUNCTION sempre_um_dono() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    PERFORM pg_advisory_xact_lock(726412);
    IF NOT EXISTS (SELECT 1 FROM contas WHERE dono_equipe AND situacao = 'ativa' AND excluida_em IS NULL AND id <> OLD.id) THEN RAISE EXCEPTION 'ultimo-dono'; END IF;
    RETURN COALESCE(NEW, OLD); END $$`);
  const valia = "OLD.dono_equipe AND OLD.situacao = 'ativa' AND OLD.excluida_em IS NULL";
  await sql(`CREATE TRIGGER contas_sempre_um_dono BEFORE UPDATE ON contas FOR EACH ROW WHEN (${valia} AND NOT (NEW.dono_equipe AND NEW.situacao = 'ativa' AND NEW.excluida_em IS NULL)) EXECUTE FUNCTION sempre_um_dono()`);
  await sql(`CREATE TRIGGER contas_nao_apagar_dono BEFORE DELETE ON contas FOR EACH ROW WHEN (${valia}) EXECUTE FUNCTION sempre_um_dono()`);
}
export async function down(sql) {
  await sql("DROP TRIGGER contas_nao_apagar_dono ON contas"); await sql("DROP TRIGGER contas_sempre_um_dono ON contas"); await sql("DROP FUNCTION sempre_um_dono");
  await sql("ALTER TABLE contas DROP COLUMN dono_equipe");
}
