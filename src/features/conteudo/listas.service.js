/** Escolher um item de uma lista do painel e conferir um limite. Lê do banco: o item desligado agora há pouco já não entra. */
import { EDITAVEL } from "../../config/conteudo/index.js";
import { estaLigado } from "../../config/conteudo/listas.js";
import { invalido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { conteudoAgora, conteudoDe, conteudoEm } from "./conteudos-ler.service.js";

/** Quando a pessoa agiu, se foi sem internet. Passado do prazo da fila, a hora do celular ainda serve para saber o que ela via. */
const semRede = (feito) => { const quando = feito?.informado; return quando && quando < agora() ? quando : null; };
/**
 * O item, pelo id ou pelo nome. Vale também o nome inicial: o aplicativo que ainda não releu a lista manda esse.
 * `atual`: o que a pessoa já tinha continua valendo para ela, mesmo desligado.
 * `feito`: o de middlewares/feito-em.js. Escolhido sem internet, vale se existia naquela hora, e com o nome de lá.
 */
export async function escolher(chave, lista, pedido, { campo, erro, atual, feito }, transaction) {
  const deAntes = EDITAVEL[chave][lista].find((i) => i.nome === pedido)?.id;
  const achar = ({ valor }) => { const l = valor[lista] ?? []; return l.find((i) => i.id === pedido) ?? l.find((i) => i.nome === pedido) ?? l.find((i) => i.id === deAntes); };
  const quando = semRede(feito), naHora = quando && achar(await conteudoEm(chave, quando, transaction));
  if (naHora && estaLigado(naHora)) return naHora;
  const item = achar(await conteudoAgora(chave, transaction));
  if (!item || (!estaLigado(item) && item.id !== atual)) throw invalido("dado-invalido", erro, { campo });
  return item;
}
/** Lista opcional, com texto livre no lugar de "Outro": o nome de agora, para guardar como texto. O que não é id da lista fica como veio, e item desligado não impede a ação. */
export const nomeDoMotivo = async (lista, pedido, transaction) => (await conteudoAgora("motivos", transaction)).valor[lista].find((i) => i.id === pedido)?.nome ?? pedido;
/** Os ids do que a loja oferece, conferidos dentro da transação que publica. */
export async function conferirOferece(ids = [], campo = "perks", transaction) {
  for (const id of ids) await escolher("opcoes", "oferece", id, { campo, erro: "Um dos itens que a loja oferece saiu da lista. Escolha de novo." }, transaction);
}
/** O nome que o item tinha naquela versão. Item que saiu do nada, ou texto livre: ele mesmo. */
export const nomeNaEpoca = async (chave, lista, id, versao, transaction) => (await conteudoDe(chave, versao, transaction))[lista].find((i) => i.id === id)?.nome ?? id;
/** `valor`: texto ou lista. */
export async function conferirLimite(nome, valor, campo, transaction, feito) {
  const quando = semRede(feito), max = Math.max((await conteudoAgora("limites", transaction)).valor[nome], quando ? (await conteudoEm("limites", quando, transaction)).valor[nome] : 0);
  if (valor && valor.length > max) throw invalido("dado-invalido", Array.isArray(valor) ? `Escolha até ${max}.` : `Use até ${max} letras.`, { campo });
}
