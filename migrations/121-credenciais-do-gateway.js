/**
 * As credenciais do gateway de pagamento. Trocar é criar outra linha: o que foi gravado não muda, só pode ser apagado ao desligar.
 * `valores_cifrados` só abre com a CHAVE_DADOS, que fica no servidor. `finais` é o que o painel mostra.
 */
export async function up(sql) {
  await sql(`CREATE TABLE credenciais_gateway (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provedor text NOT NULL CHECK (provedor IN ('efi')), ambiente text NOT NULL CHECK (ambiente IN ('teste','producao')),
    situacao text NOT NULL DEFAULT 'rascunho' CHECK (situacao IN ('rascunho','ativa','antiga','desligada')),
    valores_cifrados bytea, finais jsonb NOT NULL, conta_indice text NOT NULL, reserva_centavos bigint NOT NULL DEFAULT 0 CHECK (reserva_centavos >= 0),
    certificado_de timestamptz NOT NULL, certificado_ate timestamptz NOT NULL, avisado_dias int,
    testada_em timestamptz, teste_ok boolean, teste jsonb, criada_por uuid REFERENCES contas, ativada_em timestamptz, antiga_ate timestamptz, desligada_em timestamptz, motivo text NOT NULL DEFAULT '',
    criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
    CHECK ((situacao = 'desligada') = (valores_cifrados IS NULL)), CHECK (situacao <> 'antiga' OR antiga_ate IS NOT NULL))`);
  await sql("CREATE UNIQUE INDEX credenciais_gateway_ativa ON credenciais_gateway (provedor) WHERE situacao = 'ativa'");
  await sql(`CREATE FUNCTION credencial_fechada() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'credencial não some: desligue'; END IF;
    IF OLD.situacao = 'desligada' THEN RAISE EXCEPTION 'credencial desligada não volta'; END IF;
    IF (NEW.valores_cifrados IS NOT NULL AND NEW.valores_cifrados <> OLD.valores_cifrados) OR NEW.ambiente <> OLD.ambiente OR NEW.provedor <> OLD.provedor OR NEW.conta_indice <> OLD.conta_indice OR NEW.finais <> OLD.finais OR NEW.certificado_ate <> OLD.certificado_ate
      THEN RAISE EXCEPTION 'credencial não muda: grave outra'; END IF;
    RETURN NEW; END $$`);
  await sql("CREATE TRIGGER credenciais_gateway_fixas BEFORE UPDATE OR DELETE ON credenciais_gateway FOR EACH ROW EXECUTE FUNCTION credencial_fechada()");
}
export async function down(sql) { await sql("DROP TABLE credenciais_gateway"); await sql("DROP FUNCTION credencial_fechada"); }
