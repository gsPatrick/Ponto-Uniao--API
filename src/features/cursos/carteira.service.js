/**
 * Carteira de trabalho digital, em PDF: quem já trabalhou na função comprova a experiência e não precisa do curso.
 * É opcional. A pessoa diz de quais funções, a equipe confere e responde em até 72 horas úteis.
 * Trocar uma carteira já aceita volta tudo para análise: o que a antiga liberava fecha para reserva nova até a resposta.
 * Recusada por erro de envio, a aceita antes volta a valer. Na suspeita, não volta (carteira-decidir.service.js).
 * Reserva já feita não cai, e função com curso feito continua liberada pelo curso.
 */
import { cursoDaLista } from "../../config/conteudo/cursos.js";
import { recusaDe } from "../../config/conteudo/recusas.js";
import { ativas } from "../../config/funcoes.js";
import { Arquivo, Carteira, Conta, CursoFeito, sequelize } from "../../models/index.js";
import { conflito, invalido, naoPermitido } from "../../utils/app-error.js";
import { somarUteis } from "../../utils/dia-util.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { prepararEnvio } from "../arquivos/arquivos.service.js";
import { mudou } from "../avisos/avisar.service.js";
import { nomeCurso } from "../missoes/missoes.constants.js";
import { regrasAgora } from "../regras/regras.service.js";

const PAPEL = "carteira";
/** Motivo que esta cópia da API ainda não leu conta como suspeita: até lá, só o suporte. Vazio: a equipe limpou o alerta. */
const suspeita = (c) => c.situacao === "recusada" && !!c.recusa && !recusaDe(c.recusa)?.devolve;
/** A que vale agora: a última aceita, se nada depois dela está em análise ou sob suspeita. Ou null. */
export async function carteiraValida(contaId, transaction) {
  for (const c of await Carteira.findAll({ where: { contaId }, order: [["enviadaEm", "DESC"]], transaction })) {
    if (c.situacao === "aceita") return c;
    if (c.situacao === "analise" || suspeita(c)) return null;
  }
  return null;
}
/** Abre as funções daquela carteira, menos as que o curso já abriu. Devolve se havia carteira para valer. */
export async function liberarDaCarteira(c, transaction) {
  if (!c) return false;
  await CursoFeito.bulkCreate(c.aceitas.map((curso) => ({ contaId: c.contaId, curso, em: c.decididaEm, origem: "carteira" })), { ignoreDuplicates: true, transaction });
  return true;
}
/** O último envio, com o que a carteira já liberou. `voltou`: ele foi recusado e a de antes continua valendo. `suporte`: a conversa segue com o suporte. `null`: nunca enviou. */
export async function carteiraDe(contaId, transaction) {
  const c = await Carteira.findOne({ where: { contaId }, order: [["enviadaEm", "DESC"]], transaction });
  if (!c) return null;
  const livres = await CursoFeito.findAll({ where: { contaId, origem: "carteira" }, order: [["curso", "ASC"]], transaction });
  return {
    id: c.id, situacao: c.situacao, funcoes: c.funcoes, aceitas: c.aceitas, motivo: c.motivo, enviada: diaEm(c.enviadaEm), ate: c.ate,
    liberadas: livres.map((l) => l.curso), voltou: c.situacao === "recusada" && livres.length > 0, suporte: suspeita(c), arquivo: c.arquivoId ? `/v1/arquivos/${c.arquivoId}/conteudo` : "",
  };
}
async function podeEnviar(contaId, transaction) {
  if (await Carteira.count({ where: { contaId, situacao: "analise" }, transaction })) throw conflito("em-analise", "A sua carteira já está em análise.");
}
/** Primeiro passo: reserva o lugar do arquivo. */
export async function prepararCarteira(conta) {
  await podeEnviar(conta.id);
  return prepararEnvio(conta.id, PAPEL);
}
/** Segundo passo, com o PDF já guardado: entra na fila da equipe. */
export const confirmarCarteira = (conta, { arquivo, funcoes }) => sequelize.transaction(async (transaction) => {
  await Conta.findByPk(conta.id, { attributes: ["id"], lock: transaction.LOCK.NO_KEY_UPDATE, transaction });
  await podeEnviar(conta.id, transaction);
  const a = await Arquivo.findOne({ where: { id: arquivo, contaId: conta.id, papel: PAPEL, situacao: "pronto" }, transaction });
  if (!a) throw naoPermitido("sem-arquivo", "O arquivo ainda não chegou. Envie de novo.", { campo: "arquivo" });
  if (a.mime !== "application/pdf") throw invalido("so-pdf", "Envie a carteira em PDF, baixada do aplicativo Carteira de Trabalho Digital.", { campo: "arquivo" });
  if (!funcoes.every((id) => ativas().some((f) => f.id === id))) throw invalido("funcao", "Escolha a função.", { campo: "funcoes" });
  const fechada = funcoes.find((id) => cursoDaLista(id)?.card === false);
  if (fechada) throw naoPermitido("so-treinamento", `${nomeCurso(fechada)} só abre com o treinamento. Tire essa função e envie de novo.`, { campo: "funcoes" });
  const feitos = await CursoFeito.findAll({ where: { contaId: conta.id }, transaction });
  const comCurso = new Set(feitos.filter((f) => f.origem !== "carteira").map((f) => f.curso));
  const daAntiga = feitos.filter((f) => f.origem === "carteira").map((f) => f.curso);
  const faltam = [...new Set([...daAntiga, ...funcoes])].filter((id) => !comCurso.has(id));
  if (!funcoes.some((id) => !comCurso.has(id))) throw naoPermitido("ja-liberada", "Você já tem o curso destas funções.", { campo: "funcoes" });
  const quando = agora(), { valores } = await regrasAgora(transaction); // o prazo prometido fica gravado
  await Carteira.create({ contaId: conta.id, arquivoId: a.id, funcoes: faltam, situacao: "analise", enviadaEm: quando, ate: somarUteis(diaEm(quando), valores.CARTEIRA_ANALISE_DIAS) }, { transaction });
  if (daAntiga.length) await CursoFeito.destroy({ where: { contaId: conta.id, origem: "carteira" }, transaction });
  await mudou({ conta: conta.id }, transaction);
  return carteiraDe(conta.id, transaction);
});
