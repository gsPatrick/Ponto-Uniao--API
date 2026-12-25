/** O saldo da unidade está acabando. Um aviso por recarga: o próximo só depois de recarregar. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { regrasAgora } from "../regras/regras.service.js";
import { avisar } from "../avisos/avisar.service.js";

export async function avisarSaldoBaixo() {
  const { FATURA_LIGADA, SALDO_BAIXO } = (await regrasAgora()).valores; // fala do saldo de agora: vale a regra de agora
  if (FATURA_LIGADA) return 0;
  const unidades = await sequelize.query(`SELECT u.id, u.nome, u.empresa_id AS empresa, r.id AS recarga FROM unidades u JOIN empresas e ON e.id = u.empresa_id
    JOIN LATERAL (SELECT id FROM movimentos WHERE unidade_id = u.id AND tipo = 'recarga' ORDER BY em DESC, id LIMIT 1) r ON true
    WHERE u.removida_em IS NULL AND e.situacao <> 'desativada' AND e.encerramento_pedido_em IS NULL
      AND NOT EXISTS (SELECT 1 FROM eventos v WHERE v.chave = 'saldo-baixo:' || r.id)
      AND (SELECT coalesce(sum(centavos), 0) FROM movimentos WHERE unidade_id = u.id) < :minimo LIMIT 5000`, { replacements: { minimo: SALDO_BAIXO * 100 }, type: QueryTypes.SELECT });
  return cadaUm(unidades, (u) => sequelize.transaction((t) => avisar({ empresa: u.empresa, unidade: u.id, permissao: "dinheiro", tipo: "saldoBaixo", titulo: "Saldo baixo", texto: `Unidade ${u.nome}. Recarregue para continuar publicando.`, chave: `saldo-baixo:${u.recarga}` }, t)));
}
