/**
 * A fila dos avisos do gateway. O aviso só diz para onde olhar, então daqui saem o tipo e o nosso id: nada de nome, CPF, chave ou valor.
 * Um por registro enquanto espera. `vezes` conta os repetidos: se chegou outro enquanto este era tratado, ele é olhado de novo.
 */
export async function up(sql) {
  await sql(`CREATE TABLE avisos_gateway (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), credencial_id uuid NOT NULL REFERENCES credenciais_gateway, tipo text NOT NULL CHECK (tipo IN ('cobranca','pix')), id_externo text NOT NULL,
    situacao text NOT NULL DEFAULT 'espera' CHECK (situacao IN ('espera','feito','desistiu')), vezes integer NOT NULL DEFAULT 1, tentativas integer NOT NULL DEFAULT 0,
    proxima_em timestamptz NOT NULL, motivo text NOT NULL DEFAULT '', criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now())`);
  await sql("CREATE UNIQUE INDEX avisos_gateway_um ON avisos_gateway (credencial_id, tipo, id_externo) WHERE situacao = 'espera'");
  await sql("CREATE INDEX avisos_gateway_fila ON avisos_gateway (proxima_em) WHERE situacao = 'espera'");
  // Chegou aviso com o segredo certo: o endereço funciona. Sem isso, não dá para ligar o automático.
  await sql("ALTER TABLE credenciais_gateway ADD COLUMN aviso_em timestamptz");
}
export async function down(sql) {
  await sql("ALTER TABLE credenciais_gateway DROP COLUMN aviso_em");
  await sql("DROP TABLE avisos_gateway");
}
