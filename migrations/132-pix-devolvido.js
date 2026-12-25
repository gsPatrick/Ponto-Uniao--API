/**
 * O Pix que o banco devolve depois de pago, inteiro ou em parte.
 * `fim_a_fim`: o código do banco para o Pix. É por ele que alguns avisos chegam. `devolvido_centavos`: quanto voltou deste envio; zera ao reenviar.
 * `repartido_centavos`: o que saiu deste Pix para outro, desde o começo. `devolucao_a_conferir_em`: a Efí avisou, e a consulta não confirmou o valor.
 * `ganhos.volta_de`: a parte que voltou de um ganho já pago. O ganho da missão continua um só.
 */
export async function up(sql) {
  await sql(`ALTER TABLE repasses ADD COLUMN fim_a_fim text, ADD COLUMN devolvido_centavos bigint NOT NULL DEFAULT 0 CHECK (devolvido_centavos >= 0), ADD COLUMN repartido_centavos bigint NOT NULL DEFAULT 0 CHECK (repartido_centavos >= 0),
    ADD COLUMN devolvido_em timestamptz, ADD COLUMN devolucao_vista_em timestamptz, ADD COLUMN devolucao_a_conferir_em timestamptz`);
  await sql("CREATE UNIQUE INDEX repasses_fim_a_fim ON repasses (fim_a_fim) WHERE fim_a_fim IS NOT NULL");
  await sql("CREATE INDEX repasses_a_conferir ON repasses (devolucao_a_conferir_em) WHERE devolucao_a_conferir_em IS NOT NULL");
  await sql("CREATE INDEX repasses_pagos_no_gateway ON repasses (pago_em) WHERE modo = 'automatico' AND situacao = 'pago'");
  await sql("ALTER TABLE ganhos ADD COLUMN volta_de uuid REFERENCES ganhos");
  await sql("ALTER TABLE ganhos DROP CONSTRAINT ganhos_participacao_id_key");
  await sql("CREATE UNIQUE INDEX ganhos_um_por_participacao ON ganhos (participacao_id) WHERE volta_de IS NULL");
  await sql("CREATE INDEX ganhos_da_participacao ON ganhos (participacao_id)");
  await sql("ALTER TABLE avisos_gateway DROP CONSTRAINT avisos_gateway_tipo_check");
  await sql("ALTER TABLE avisos_gateway ADD CONSTRAINT avisos_gateway_tipo_check CHECK (tipo IN ('cobranca','pix','devolucao'))");
}
/** Com parte devolvida no livro, desfazer falha: o valor não pode sumir. */
export async function down(sql) {
  await sql("ALTER TABLE ganhos ADD CONSTRAINT ganhos_participacao_id_key UNIQUE (participacao_id)");
  await sql("DROP INDEX ganhos_um_por_participacao"); await sql("DROP INDEX ganhos_da_participacao"); await sql("ALTER TABLE ganhos DROP COLUMN volta_de");
  await sql("DELETE FROM avisos_gateway WHERE tipo = 'devolucao'"); await sql("ALTER TABLE avisos_gateway DROP CONSTRAINT avisos_gateway_tipo_check");
  await sql("ALTER TABLE avisos_gateway ADD CONSTRAINT avisos_gateway_tipo_check CHECK (tipo IN ('cobranca','pix'))");
  await sql("DROP INDEX repasses_pagos_no_gateway"); await sql("DROP INDEX repasses_a_conferir"); await sql("DROP INDEX repasses_fim_a_fim");
  await sql("ALTER TABLE repasses DROP COLUMN fim_a_fim, DROP COLUMN devolvido_centavos, DROP COLUMN repartido_centavos, DROP COLUMN devolvido_em, DROP COLUMN devolucao_vista_em, DROP COLUMN devolucao_a_conferir_em");
}
