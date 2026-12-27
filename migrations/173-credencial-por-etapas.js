/**
 * A credencial da Efí pode ser gravada por etapas: primeiro os dados, depois o certificado. Rascunho sem certificado existe; para valer, ele é obrigatório.
 * Desfazer não apaga rascunho: com algum sem certificado, a volta é recusada pelo banco.
 */
const gatilho = (certificado) => `CREATE OR REPLACE FUNCTION credencial_fechada() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'credencial não some: desligue'; END IF;
    IF OLD.situacao = 'desligada' THEN RAISE EXCEPTION 'credencial desligada não volta'; END IF;
    IF (NEW.valores_cifrados IS NOT NULL AND NEW.valores_cifrados <> OLD.valores_cifrados) OR NEW.ambiente <> OLD.ambiente OR NEW.provedor <> OLD.provedor OR NEW.conta_indice <> OLD.conta_indice OR NEW.finais <> OLD.finais OR ${certificado}
      THEN RAISE EXCEPTION 'credencial não muda: grave outra'; END IF;
    RETURN NEW; END $$`;
export async function up(sql) {
  await sql("ALTER TABLE credenciais_gateway ALTER COLUMN certificado_de DROP NOT NULL, ALTER COLUMN certificado_ate DROP NOT NULL");
  await sql("ALTER TABLE credenciais_gateway ADD CONSTRAINT credenciais_gateway_certificado CHECK (situacao IN ('rascunho', 'desligada') OR (certificado_de IS NOT NULL AND certificado_ate IS NOT NULL))");
  await sql(gatilho("NEW.certificado_ate IS DISTINCT FROM OLD.certificado_ate"));
}
export async function down(sql) {
  await sql("ALTER TABLE credenciais_gateway DROP CONSTRAINT credenciais_gateway_certificado");
  await sql("ALTER TABLE credenciais_gateway ALTER COLUMN certificado_de SET NOT NULL, ALTER COLUMN certificado_ate SET NOT NULL");
  await sql(gatilho("NEW.certificado_ate <> OLD.certificado_ate"));
}
