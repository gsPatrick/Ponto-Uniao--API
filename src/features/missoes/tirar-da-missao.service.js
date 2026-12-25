/** Tira a pessoa de uma missão que ainda não começou, sem culpa dela: não conta falta, cancelamento, suspensão nem missão seguida. */
import { avisar } from "../avisos/avisar.service.js";
import { missaoEscrita } from "../participacao/missao-textos.service.js";
import { dentro, mudar } from "../participacao/participacao.service.js";
import { avisarQueAbriu } from "./vaga-aberta.service.js";

/**
 * Chame dentro de comMissao, com as reservas já conferidas. `origem` fica em `antes` e separa este caso de quem não confirmou.
 * `avisos`: { pessoa, loja }, os dois modelos de config/conteudo/avisos.js. O nome só chega à loja se o texto dela aceita {pessoa}.
 * O saldo não muda aqui: o valor segue reservado para quem assumir, e a tarefa do fim da missão devolve o que sobrar.
 */
export async function tirarDaMissao(m, saem, { origem, acao, por, avisos, menos }, transaction) {
  const lotada = dentro(m).length >= m.vagas;
  for (const p of saem) {
    const h = await mudar(p, { situacao: "perdeu", antes: origem }, { por, acao }, transaction);
    const dados = { missao: missaoEscrita(m), pessoa: p.autonomo?.nome ?? "uma pessoa" };
    await avisar({ conta: p.contaId, modelo: avisos.pessoa, dados, missao: m.id, chave: `caiu:${h.id}` }, transaction);
    await avisar({ empresa: m.empresaId, unidade: m.unidadeId, permissao: "missoes", modelo: avisos.loja, dados, missao: m.id, chave: `caiu-loja:${h.id}` }, transaction);
  }
  if (saem.length && lotada) await avisarQueAbriu(m, transaction, { menos });
}
