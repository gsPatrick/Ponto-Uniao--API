/** O saldo da unidade está acabando. Um aviso por recarga: o próximo só depois de recarregar. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { regrasAgora } from "../regras/regras.service.js";
import { COM_SALDO_BAIXO } from "../saldo/saldo-baixo.service.js";
import { avisar } from "../avisos/avisar.service.js";

export async function avisarSaldoBaixo() {
  const { FATURA_LIGADA, SALDO_BAIXO } = (await regrasAgora()).valores; // fala do saldo de agora: vale a regra de agora
  if (FATURA_LIGADA) return 0;
  const unidades = await sequelize.query(`SELECT u.id, u.nome, u.empresa_id AS empresa, r.id AS recarga ${COM_SALDO_BAIXO}
      AND NOT EXISTS (SELECT 1 FROM eventos v WHERE v.chave = 'saldo-baixo:' || r.id) LIMIT 5000`, { replacements: { minimo: SALDO_BAIXO * 100 }, type: QueryTypes.SELECT });
  return cadaUm(unidades, (u) => sequelize.transaction((t) => avisar({ empresa: u.empresa, unidade: u.id, permissao: "dinheiro", modelo: "saldo-baixo", dados: { unidade: u.nome }, chave: `saldo-baixo:${u.recarga}` }, t)));
}
