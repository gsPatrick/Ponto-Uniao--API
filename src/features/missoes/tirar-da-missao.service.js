/** Tira a pessoa de uma missão que ainda não começou, sem culpa dela: não conta falta, cancelamento, suspensão nem missão seguida. */
import { avisar } from "../avisos/avisar.service.js";
import { resumoMissao } from "../participacao/missao-textos.service.js";
import { dentro, mudar } from "../participacao/participacao.service.js";
import { avisarQueAbriu } from "./vaga-aberta.service.js";

/**
 * Chame dentro de comMissao, com as reservas já conferidas. `origem` fica em `antes` e separa este caso de quem não confirmou.
 * `avisos(p)` devolve { pessoa: [titulo, resto], loja: [titulo, resto] }.
 * O saldo não muda aqui: o valor segue reservado para quem assumir, e a tarefa do fim da missão devolve o que sobrar.
 */
export async function tirarDaMissao(m, saem, { origem, acao, por, avisos, menos }, transaction) {
  const lotada = dentro(m).length >= m.vagas;
  for (const p of saem) {
    const h = await mudar(p, { situacao: "perdeu", antes: origem }, { por, acao }, transaction);
    const { pessoa, loja } = avisos(p);
    await avisar({ conta: p.contaId, tipo: "evento", titulo: pessoa[0], texto: resumoMissao(m, pessoa[1]), missao: m.id, chave: `caiu:${h.id}` }, transaction);
    await avisar({ empresa: m.empresaId, unidade: m.unidadeId, permissao: "missoes", tipo: "desistiu", titulo: loja[0], texto: resumoMissao(m, loja[1]), missao: m.id, chave: `caiu-loja:${h.id}` }, transaction);
  }
  if (saem.length && lotada) await avisarQueAbriu(m, transaction, { menos });
}
