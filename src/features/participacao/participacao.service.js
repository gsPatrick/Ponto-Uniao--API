/** Toda ação sobre uma missão passa por aqui: trava, muda, guarda o histórico. */
import { Op } from "sequelize";
import { Autonomo, Empresa, Historico, Missao, Participacao, Unidade, sequelize } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { centavosDe, combinado } from "../../utils/horas.js";
import { agora } from "../../utils/relogio.js";
import { custoDe } from "../../utils/taxa.js";
import { mudou } from "../avisos/avisar.service.js";
import { creditar } from "../ganhos/ganho-creditar.service.js";
import { lancar } from "../saldo/saldo-lancar.service.js";
import { detalheMissao } from "./missao-textos.service.js";

export const FORA = ["saiu", "perdeu"];
/** O `antes` da reserva que caiu com a suspensão de uma falta. */
export const CAIU = "suspensao";
/** O `antes` da reserva que a equipe cancelou. */
export const EQUIPE = "equipe";
/** Saiu sem ser por não confirmar: não conta como nada para a pessoa. */
export const SEM_CULPA = ["falta", CAIU, EQUIPE];
/** Perdeu o lugar por não confirmar. Os de SEM_CULPA também ficam como "perdeu", mas não são isso. */
export const perdeuLugar = (p) => p.situacao === "perdeu" && !SEM_CULPA.includes(p.antes);
export const naMissao = { situacao: { [Op.notIn]: FORA } };
export const COM_GENTE = [
  { model: Empresa, as: "empresa" }, { model: Unidade, as: "unidade" },
  { model: Participacao, as: "participacoes", separate: true, order: [["criadoEm", "ASC"]], include: { model: Autonomo, as: "autonomo", attributes: ["contaId", "nome", "apelido", "camisetaEm"] } },
];
/** Trava a linha da missão: duas pessoas na última vaga, ou loja e pessoa ao mesmo tempo, entram em fila. */
/** [ocupados, lugares], ou null se a loja cancelou. */
const lugares = (m) => (m.canceladaEm ? null : [dentro(m).length, m.vagas]);
export const comMissao = (id, fn) => sequelize.transaction(async (transaction) => {
  const trava = await Missao.findByPk(id, { lock: true, transaction });
  if (!trava) throw naoExiste("Não encontramos esta missão.");
  const missao = await Missao.findByPk(id, { include: COM_GENTE, transaction });
  const antes = lugares(missao), resposta = await fn(missao, transaction), depois = lugares(missao);
  // `vaga`: só quando muda o que os outros veem na lista. Vai a quem está olhando, sem dizer de quem é o lugar.
  await mudou({ ...(String(antes) !== String(depois) && { vaga: depois }), missao: id, empresa: missao.empresaId, unidade: missao.unidadeId, contas: missao.participacoes.filter((p) => !FORA.includes(p.situacao)).map((p) => p.contaId) }, transaction);
  return resposta;
});
export const dentro = (missao) => missao.participacoes.filter((p) => !FORA.includes(p.situacao));
export function acharPessoa(missao, contaId) {
  const p = dentro(missao).find((x) => x.contaId === contaId);
  if (!p) throw naoExiste("Esta pessoa não está na missão.");
  return p;
}
export function exigir(p, situacoes, message = "Agora não dá para fazer isso.") {
  if (!situacoes.includes(p.situacao)) throw naoPermitido("situacao", message);
}
/** Muda e registra. Devolve o histórico: o id dele serve de chave única para saldo e avisos. */
export async function mudar(p, campos, { por, acao, feito, detalhe = {} }, transaction) {
  const de = p.situacao;
  await p.update(campos, { transaction });
  return Historico.create({ participacaoId: p.id, de, para: p.situacao, por, acao, detalhe, informadoEm: feito?.informado ?? null, em: agora() }, { transaction });
}
/** Fecha a conta: o valor fica gravado, vira ganho, e a sobra volta se a missão foi paga antes. */
export async function fechar(missao, p, minutos, { por, porNome = "", acao, feito, campos = {} }, transaction) {
  if (p.horasOkEm) throw naoPermitido("horas-confirmadas", "As horas já foram confirmadas.");
  const centavos = centavosDe(minutos, missao.valorHoraCentavos);
  await mudar(p, { ...campos, situacao: "finalizada", horasOkEm: agora(), valorCentavos: centavos }, { por, acao, feito, detalhe: { minutos, centavos } }, transaction);
  await creditar(p, centavos, missao.modo, transaction);
  if (missao.pagaAntes) await devolver(missao, custoDe(missao, combinado(missao, p)) - custoDe(missao, minutos), "Horas não trabalhadas", { chave: `horas:${p.id}`, por: porNome, participacaoId: p.id }, transaction);
  return p;
}
/** Positivo volta para o saldo da unidade; negativo cobra. Só para missão paga antes. */
export async function devolver(missao, centavos, texto, { chave, por = "", participacaoId, podeFaltar }, transaction) {
  if (missao.pagaAntes) await lancar({ unidadeId: missao.unidadeId, tipo: centavos > 0 ? "estorno" : "missao", centavos, por, texto, detalhe: detalheMissao(missao), missaoId: missao.id, participacaoId, chave, podeFaltar }, transaction);
}
