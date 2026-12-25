/**
 * O alerta que a equipe vê antes de pagar: a chave Pix mudou depois do pedido, ou há poucos dias.
 * O dinheiro vai sempre para a chave de agora. O alerta não segura o Pix: pede que alguém confira.
 * A conta do motivo mora só aqui, em SQL, para a lista, o filtro, o contador e o "feito" nunca discordarem.
 */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { conflito } from "../../utils/app-error.js";
import { daqui } from "../../utils/relogio.js";
import { regrasAgora } from "../regras/regras.service.js";

const TEXTO = { "trocada-depois-do-pedido": "A chave Pix mudou depois deste pedido.", "trocada-recente": "A chave Pix mudou há poucos dias." };
/** `a` é a tabela autonomos. Quem consulta passa `recente`, de `desdeRecente()`. */
const motivoSql = (pedidoEm) => `CASE WHEN a.pix_trocado_em >= ${pedidoEm} THEN 'trocada-depois-do-pedido' WHEN a.pix_trocado_em > :recente THEN 'trocada-recente' END`;
/** Só no Pix que ainda vai sair: o que espera e o devolvido, que pode ser reenviado. `r` é repasses. */
export const COM_ALERTA = "(r.situacao IN ('enviando','falhou') AND (a.pix_trocado_em >= r.criado_em OR a.pix_trocado_em > :recente))";
export const CAMPOS_ALERTA = `CASE WHEN ${COM_ALERTA} THEN ${motivoSql("r.criado_em")} END AS alerta_motivo, a.pix_trocado_em, a.pix_trocado_por, a.pix_anterior`;
/** A regra é a de agora: vale na próxima vez que a equipe olhar. Com 0 dias, só conta a troca depois do pedido. */
export async function desdeRecente(transaction) {
  const { valores } = await regrasAgora(transaction);
  return daqui({ dias: -valores.CHAVE_PIX_RECENTE_DIAS });
}
export const verAlerta = (l) => (l?.alerta_motivo ? { motivo: l.alerta_motivo, texto: TEXTO[l.alerta_motivo], trocadaEm: l.pix_trocado_em, quem: l.pix_trocado_por, anterior: l.pix_anterior } : null);

const ler = async (sql, id, transaction) => verAlerta((await sequelize.query(sql, { replacements: { id, recente: await desdeRecente(transaction) }, type: QueryTypes.SELECT, transaction }))[0]);
export const alertaDoPix = (id, transaction) => ler(`SELECT ${CAMPOS_ALERTA} FROM repasses r JOIN autonomos a ON a.conta_id = r.conta_id WHERE r.id = :id`, id, transaction);
/** Na ficha: compara com o Pix mais antigo que ainda espera. */
export const alertaDaConta = (id) => ler(`SELECT ${motivoSql("(SELECT min(r.criado_em) FROM repasses r WHERE r.conta_id = a.conta_id AND r.situacao IN ('enviando','falhou'))")} AS alerta_motivo, a.pix_trocado_em, a.pix_trocado_por, a.pix_anterior FROM autonomos a WHERE a.conta_id = :id`, id);

/**
 * Com alerta, só passa quem diz qual troca conferiu: o `trocadaEm` que a tela mostrou. Outra troca no meio tem outro horário.
 * Chame com a fila da pessoa travada. Devolve o alerta conferido, para a auditoria, ou null.
 */
export async function exigirConferencia(r, autonomo, conferido, transaction) {
  const alerta = await alertaDoPix(r.id, transaction);
  if (!alerta || conferido?.getTime() === alerta.trocadaEm.getTime()) return alerta;
  const novo = { alerta, chave: r.chaveMascarada, pixTipo: autonomo.pixTipo };
  if (conferido) throw conflito("chave-trocada", "A chave Pix mudou de novo depois que você conferiu. Veja a situação nova.", novo);
  throw conflito("conferir-chave", `${alerta.texto} Confira antes de marcar como feito.`, novo);
}
