/** Todo dia: o dinheiro na conta do gateway cobre o que é das empresas e das pessoas? Só da parte automática. */
import { CredencialGateway } from "../../models/index.js";
import { efiDe } from "../../providers/pagamentos/efi/aberta.js";
import { foraDoAr, naoPermitido } from "../../utils/app-error.js";
import { paraCentavos, reais } from "../../utils/horas.js";
import { emReais } from "../../utils/moeda.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { comTaxaSql } from "../../utils/valor-sql.js";
import { caixa } from "../equipe-dinheiro/equipe-caixa.service.js";
import { devolucaoAConferir } from "../pagamentos/devolucao.service.js";
import { avisarDonos } from "../equipe-donos/equipe-donos.service.js";
import { consulta } from "../faturas/faturas-lista.service.js";

/**
 * Em centavos. `emVoo`: a Efí já aceitou e ainda não disse que pagou; pode ou não ter saído do saldo dela.
 * `comissao`: o que o Ponto União ganhou na parte automática e ainda não tirou. É a conta desde o começo, então o acerto de uma semana entra na outra.
 */
export async function contaDoAutomatico() {
  const [c] = await consulta(`SELECT
    (SELECT coalesce(sum(${comTaxaSql("p.valor_centavos")} - p.valor_centavos), 0) FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE m.modo = 'automatico' AND m.cancelada_em IS NULL AND p.horas_ok_em IS NOT NULL)::bigint AS missoes,
    (SELECT coalesce(sum(taxa_centavos), 0) FROM repasses WHERE modo = 'automatico' AND situacao = 'pago')::bigint AS antecipacoes,
    (SELECT coalesce(sum(centavos + repartido_centavos), 0) FROM repasses WHERE modo = 'automatico' AND id_externo LIKE 'cred-%')::bigint AS creditos,
    (SELECT coalesce(sum(centavos), 0) FROM comissoes WHERE situacao <> 'falhou')::bigint AS tirada,
    (SELECT coalesce(sum(centavos), 0) FROM comissoes WHERE situacao = 'enviando')::bigint AS comissao_em_voo,
    (SELECT coalesce(sum(centavos), 0) FROM repasses WHERE modo = 'automatico' AND situacao = 'enviando' AND espera_motivo IS NULL AND tentado_em IS NOT NULL)::bigint AS em_voo`, {});
  return { devido: paraCentavos((await caixa(["automatico"])).naoESeu), emVoo: c.em_voo, comissaoEmVoo: c.comissao_em_voo, comissao: Math.max(0, c.missoes + c.antecipacoes - c.creditos - c.tirada) };
}
/**
 * Lê a conta antes e depois do saldo: se algo mudou no meio, a comparação não vale.
 * O bloqueado nunca conta como sobra: não vira comissão nem cobre o saldo antigo. Na falta ele não entra, porque pode já estar fora do saldo.
 */
export async function lerConferencia() {
  const c = await CredencialGateway.findOne({ where: { situacao: "ativa" } });
  if (!c) throw naoPermitido("sem-gateway", "Ponha uma credencial para valer antes.");
  for (let i = 0; ; i++) {
    const antes = await contaDoAutomatico();
    let preso; try { preso = await efiDe({ credencialId: c.id }).saldoComBloqueio(); } catch (e) { log.error({ motivo: e.message }, "não deu para ler o saldo do gateway"); throw foraDoAr("A Efí não respondeu. Tente de novo em instantes."); }
    const conta = await contaDoAutomatico(), { saldo, bloqueado, med, judicial } = preso;
    if (JSON.stringify(antes) === JSON.stringify(conta) || i === 2) return { c, saldo, bloqueado, med, judicial, ...conta, falta: Math.max(0, conta.devido - conta.emVoo - saldo), sobra: Math.max(0, saldo - bloqueado - conta.devido - Number(c.reservaCentavos)), firme: JSON.stringify(antes) === JSON.stringify(conta) };
  }
}
/** `aMais`: dinheiro sem dono no nosso livro. Pode ser depósito da equipe, ou um Pix ou uma recarga devolvida sem registro. */
export async function verConferencia() {
  const x = await lerConferencia();
  return { naConta: reais(x.saldo), bloqueado: { total: reais(x.bloqueado), contestacao: reais(x.med), judicial: reais(x.judicial) }, devido: reais(x.devido), emVoo: reais(x.emVoo), reserva: reais(x.c.reservaCentavos), comissao: reais(x.comissao), falta: reais(x.falta), sobra: reais(x.sobra), aMais: reais(Math.max(0, x.sobra - x.comissao - x.comissaoEmVoo)), devolucoes: await devolucaoAConferir(), cobre: x.falta === 0, conferidaEm: x.c.conferidaEm };
}
/** Avisa os donos uma vez por falta, e de novo só se o valor mudar. */
export async function conferirTodoDia() {
  if (!(await CredencialGateway.count({ where: { situacao: "ativa" } }))) return { falta: 0 };
  const { c, falta, saldo, devido, firme } = await lerConferencia();
  if (!firme) return { falta: null };
  const [n] = await CredencialGateway.update({ conferidaEm: agora(), conferenciaFalta: falta }, { where: { id: c.id, conferenciaFalta: c.conferenciaFalta } });
  if (n && falta && falta !== Number(c.conferenciaFalta)) await avisarDonos("Falta dinheiro na conta da Efí", `Na conta: ${emReais(saldo)}. Das empresas e das pessoas: ${emReais(devido)}. Faltam ${emReais(falta)}. A comissão não sai enquanto faltar. Os Pix das pessoas continuam.`);
  return { falta };
}
