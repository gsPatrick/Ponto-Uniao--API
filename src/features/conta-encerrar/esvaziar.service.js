/** O fim de uma conta: some o que identifica a pessoa e o CPF e o e-mail ficam livres. Usado ao excluir, ao fim da suspensão e ao encerrar a empresa. */
import { Auditoria } from "../../models/index.js";
import { apagar } from "../../providers/armazenamento/index.js";
import { guardarSenha, segredo } from "../../utils/cripto.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { enviouSobAlerta } from "../alertas/alertas.service.js";
import { apagarDados, NOME } from "./apagar-dados.service.js";
import { tentarEmail } from "../emails/emails.service.js";

/** Lento de propósito: calcular antes de abrir a transação. */
export const senhaDeNinguem = () => guardarSenha(segredo());
/** Chamar com a conta travada. Devolve os arquivos que saem do disco depois que a transação valer. */
export async function esvaziarConta(conta, gestor, senhaHash, transaction) {
  const { id, tipo } = conta;
  // Última conferência, com a conta travada: quem chama já devia ter esperado. O arquivo sob alerta é a prova da equipe.
  if (await enviouSobAlerta(id, transaction)) throw new Error("conta com alerta sem conclusão não pode ser apagada");
  const fora = { email: `excluida-${id}@excluida.invalid` };
  const arquivos = await apagarDados(conta, gestor, transaction);
  await gestor?.update({ nome: NOME, ...fora, removidoEm: gestor.removidoEm ?? agora() }, { transaction });
  await conta.update({ ...fora, senhaHash, cpfCifrado: null, cpfIndice: null, celular: "", motivo: "", duasEtapas: false, preferencias: {}, excluidaEm: agora() }, { transaction });
  await Auditoria.create({ contaId: id, acao: "conta.excluir", alvo: id, detalhe: { tipo, arquivos: arquivos.length } }, { transaction });
  return arquivos;
}
export async function tirarDoDisco(arquivos) {
  for (const a of arquivos) await apagar(a).catch((e) => log.error({ arquivo: a, motivo: e.message }, "arquivo de conta excluída não saiu do disco"));
}
export const avisarExclusao = (para) => tentarEmail(para, "conta-excluida");
