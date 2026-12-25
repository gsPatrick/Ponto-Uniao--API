/**
 * Papel antigo não muda. A chave `papeis` guarda o título e a observação de cada papel. `pagador` guarda como a empresa se chamava quando a fatura fechou:
 * { nome, razao, cnpj, pedido, unidades: { id: nome } }. As faturas que já existem ficam com os dados de hoje, os únicos que há.
 * Desfazer tira a coluna: versão de conteúdo não some.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const PAPEIS = {
  fatura: { titulo: "Fatura de {mes}", observacao: "" }, comprovante: { titulo: "Comprovante de pagamento", observacao: "" }, gastos: { titulo: "Gastos do mês", observacao: "" },
  extrato: { titulo: "Extrato de repasses", observacao: "" }, informe: { titulo: "Informe de {ano}", observacao: "" }, pix: { titulo: "Comprovante de Pix", observacao: "" }, aceite: { titulo: "Comprovante de aceite", observacao: "" },
};
export async function up(sql) {
  await sql("ALTER TABLE faturas ADD COLUMN pagador jsonb");
  await sql(`UPDATE faturas f SET pagador = jsonb_build_object('nome', e.nome, 'razao', e.razao, 'cnpj', e.cnpj, 'pedido', e.pedido,
    'unidades', coalesce((SELECT jsonb_object_agg(u.id, u.nome) FROM unidades u WHERE u.id = f.unidade_id OR u.id IN (SELECT m.unidade_id FROM fatura_itens i JOIN missoes m ON m.id = i.missao_id WHERE i.fatura_id = f.id)), '{}'))
    FROM empresas e WHERE e.id = f.empresa_id`);
  await gravarInicial(sql, "papeis", PAPEIS);
}
export async function down(sql) { await sql("ALTER TABLE faturas DROP COLUMN pagador"); }
