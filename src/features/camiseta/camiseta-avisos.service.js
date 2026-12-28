/** Quem precisa da camiseta e ainda não recebeu fica sabendo antes de chegar à loja. O toque e o botão do e-mail abrem a página Camiseta. */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { regraSql } from "../../utils/regra-sql.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { avisar, avisarEmTurmas } from "../avisos/avisar.service.js";
import { missaoEscrita } from "../participacao/missao-textos.service.js";
import { regrasDaReserva } from "../participacao/regras-da-reserva.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { camisetaDe } from "./camiseta.service.js";

/** Reservou sem ter pedido. Um aviso por dia, mesmo com várias reservas: são o mesmo assunto. */
export async function pedirCamiseta(m, autonomo, valores, transaction) {
  if (autonomo.camisetaEm || !regrasDaReserva(valores).SHIRT_REQUIRED) return;
  const pedido = await camisetaDe(autonomo.contaId, transaction);
  if (pedido && pedido.estado !== "recusada") return;
  await avisar({ conta: autonomo.contaId, modelo: "camiseta-pedir", dados: { missao: missaoEscrita(m) }, chave: `camiseta-pedir:${autonomo.contaId}:${diaEm(agora())}` }, transaction);
}
/** Perto da missão e ainda sem a camiseta, com ou sem pedido. Vale a regra da reserva. Quem reservou já dentro do prazo acabou de ver o aviso na tela. */
export async function lembrarCamiseta() {
  const { CAMISETA_LEMBRA_H } = (await regrasAgora()).valores, vale = (regra) => regraSql(regra, "p.regra_versao");
  const lista = await sequelize.query(`SELECT m.id, m.funcao, m.dia, m.inicio_min AS "inicioMin", m.duracao_min AS "duracaoMin", m.fuso, p.id AS participacao, p.conta_id AS conta
    FROM participacoes p JOIN missoes m ON m.id = p.missao_id JOIN autonomos a ON a.conta_id = p.conta_id
    WHERE p.situacao IN ('reservada','confirmada') AND m.cancelada_em IS NULL AND a.camiseta_em IS NULL AND m.inicio_em > :agora
      AND m.inicio_em <= :agora::timestamptz + :horas * interval '1 hour' AND p.criado_em < m.inicio_em - :horas * interval '1 hour'
      AND ${vale("CAMISETA_LIGADA")} AND ${vale("CAMISETA_OBRIGATORIA")}
      AND NOT EXISTS (SELECT 1 FROM eventos e WHERE e.chave = 'camiseta-lembrete:' || p.id) ORDER BY m.inicio_em LIMIT 5000`, { replacements: { agora: agora(), horas: CAMISETA_LEMBRA_H }, type: QueryTypes.SELECT });
  return avisarEmTurmas(lista.map((x) => ({ conta: x.conta, modelo: "camiseta-lembrete", dados: { missao: missaoEscrita(x) }, chave: `camiseta-lembrete:${x.participacao}` })));
}
