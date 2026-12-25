/** Quem pode o quê na Comunidade. O que cada situação deixa fazer é a equipe que escolhe, em `comunidade`. */
import { ComunidadePerfil, Participacao } from "../../models/index.js";
import { naoExiste, naoPermitido } from "../../utils/app-error.js";
import { contaEmVerificacao } from "../alertas/alertas.service.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";
import { suspensaoAtiva } from "../suspensao/suspensao.service.js";

export const ajustes = async (transaction) => (await conteudoAgora("comunidade", transaction)).valor;
const FRASE = {
  suspensa: "Suas reservas estão suspensas. Por enquanto, você só pode ler a Comunidade.", verificacao: "Sua conta está em verificação. Por enquanto, você só pode ler a Comunidade.",
  desativada: "Sua conta está desativada. Por enquanto, você só pode ler a Comunidade.",
};
const FECHADA = "A Comunidade não está aberta para a sua conta agora. Se precisar, fale com o suporte.";
/** A regra mais apertada entre as situações da pessoa: { pode, porque }. */
export async function situacaoDe(conta, transaction) {
  const c = await ajustes(transaction), vale = [];
  if (conta.situacao !== "ativa") vale.push("desativada");
  if (await suspensaoAtiva(conta.id, transaction)) vale.push("suspensa");
  if (await contaEmVerificacao(conta.id, transaction)) vale.push("verificacao");
  const nada = vale.find((s) => c[s] === "nada"), ler = vale.find((s) => c[s] === "ler");
  return nada ? { pode: "nada", porque: FECHADA } : ler ? { pode: "ler", porque: FRASE[ler] } : { pode: "publicar", porque: "" };
}
export async function exigirLeitura(conta) { if ((await situacaoDe(conta)).pode === "nada") throw naoPermitido("comunidade-fechada", FECHADA); }
export const meuPerfil = (contaId, transaction, lock) => ComunidadePerfil.findOne({ where: { contaId }, transaction, ...(lock && { lock: true }) });
/** O perfil de quem vai escrever, travado: sair da Comunidade ou ser parado no mesmo instante espera. */
export async function exigirEscrita(conta, transaction) {
  const s = await situacaoDe(conta, transaction);
  if (s.pode !== "publicar") throw naoPermitido("comunidade-so-leitura", s.porque);
  const p = await meuPerfil(conta.id, transaction, true);
  if (!p || p.situacao === "fora") throw naoPermitido("comunidade-entrar", "Entre na Comunidade para participar.");
  if (p.situacao === "parado") throw naoPermitido("comunidade-so-leitura", "Por enquanto, você só pode ler a Comunidade.");
  return p;
}
export async function exigirMissoes(contaId, transaction) {
  const { missoesParaPublicar: n } = await ajustes(transaction);
  if (n && await Participacao.count({ where: { contaId, situacao: "finalizada" }, transaction }) < n) throw naoPermitido("comunidade-missoes", n === 1 ? "Você publica depois da primeira missão. Já dá para comentar." : `Você publica depois de ${n} missões. Já dá para comentar.`);
}
export const sumiu = () => naoExiste("Isto não está mais na Comunidade.");
