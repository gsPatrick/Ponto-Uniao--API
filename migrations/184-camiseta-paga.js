/**
 * Pedido do cliente em 29/12/2026: a camiseta é paga por quem pede.
 * camisetas: valor e entrega em centavos, a versão das regras do pedido e o estado `pagamento`, em que o comprovante espera a equipe.
 * Pedido feito antes fica com valor 0: segue sem pagamento. O valor inicial, a entrega e o prazo moram nas regras.
 * Desfazer cancela os pedidos que esperavam a conferência e não tira os textos.
 */
import { gravarInicial } from "../src/utils/conteudo-inicial.js";

const CANAIS = { sino: true, celular: true, email: true, botao: "Ver camiseta" };
const AVISOS = {
  "camiseta-pix-confirmado": { titulo: "Recebemos o Pix da camiseta", texto: "Agora vamos separar a sua. Acompanhe em Camiseta.", ...CANAIS },
  "camiseta-pix-recusado": { titulo: "Não confirmamos o Pix da camiseta", texto: "Veja o motivo em Camiseta. Se você já pagou, envie o comprovante de novo.", ...CANAIS },
};
const ESTADOS = "'pedida','separada','pronta','entregue','cancelada','recusada','analise'";
const trava = async (sql, estados) => {
  await sql("ALTER TABLE camisetas DROP CONSTRAINT camisetas_estado_check");
  await sql(`ALTER TABLE camisetas ADD CONSTRAINT camisetas_estado_check CHECK (estado IN (${estados}))`);
};
export async function up(sql) {
  await sql(`ALTER TABLE camisetas ADD COLUMN valor_centavos integer NOT NULL DEFAULT 0 CHECK (valor_centavos >= 0),
    ADD COLUMN entrega_centavos integer NOT NULL DEFAULT 0 CHECK (entrega_centavos >= 0), ADD COLUMN regra_versao integer REFERENCES regras_versoes`);
  await sql("ALTER TABLE camisetas ALTER COLUMN regra_versao SET DEFAULT regra_atual()"); // só para os novos
  await trava(sql, `${ESTADOS},'pagamento'`);
  const [[{ valor }]] = await sql("SELECT valor FROM conteudos_versoes WHERE chave = 'avisos' AND inicial ORDER BY versao DESC LIMIT 1");
  if (!valor["camiseta-pix-confirmado"]) await gravarInicial(sql, "avisos", { ...valor, ...AVISOS }, "Entraram os avisos do Pix da camiseta");
}
export async function down(sql) {
  await sql("UPDATE camisetas SET estado = 'cancelada' WHERE estado = 'pagamento'");
  await trava(sql, ESTADOS);
  await sql("ALTER TABLE camisetas DROP COLUMN valor_centavos, DROP COLUMN entrega_centavos, DROP COLUMN regra_versao");
}
