/**
 * O vínculo de cada pessoa com a empresa, que antes era só um sim ou não em `empresas.procuracao`.
 *   socio, procurador   quem abriu a conta, como disse no cadastro
 *   convidado           entrou por convite: não depende de procuração
 *   '' (vazio)          não dá para saber: não trava ninguém, e a equipe vê na lista e resolve
 * O rascunho do cadastro é apagado ao concluir. O que ele dizia ficou em `empresas.procuracao`, e o CNPJ em `cadastros` diz quem abriu.
 */
export async function up(sql) {
  await sql("ALTER TABLE gestores ADD COLUMN vinculo text NOT NULL DEFAULT 'convidado' CHECK (vinculo IN ('socio','procurador','convidado',''))");
  await sql(`UPDATE gestores g SET vinculo = CASE WHEN e.procuracao THEN 'procurador' ELSE 'socio' END
    FROM cadastros c, empresas e WHERE c.conta_id = g.conta_id AND c.tipo = 'empresa' AND c.status = 'concluido' AND e.id = g.empresa_id AND e.cnpj = c.cnpj`);
  // Empresa sem quem abriu: qualquer Responsável de hoje pode ser essa pessoa.
  await sql(`UPDATE gestores g SET vinculo = '' WHERE g.papel = 'dono' AND g.aceito_em IS NOT NULL AND g.removido_em IS NULL
    AND NOT EXISTS (SELECT 1 FROM gestores o WHERE o.empresa_id = g.empresa_id AND o.vinculo <> 'convidado')
    AND NOT EXISTS (SELECT 1 FROM empresas e WHERE e.id = g.empresa_id AND e.situacao = 'encerrada')`);
}
export async function down(sql) { await sql("ALTER TABLE gestores DROP COLUMN vinculo"); }
