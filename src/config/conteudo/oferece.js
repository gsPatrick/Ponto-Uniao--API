/** O que a loja oferece, com o nome de cada versão: a missão antiga mostra o do dia em que foi publicada. Fica na memória, porque o formato da missão é montado sem ir ao banco. */
const NOMES = { refeicao: "Refeição", lanche: "Lanche", transporte: "Ajuda de transporte", estacionamento: "Estacionamento", armario: "Armário", uniforme: "Uniforme emprestado" };
export const OFERECE_INICIAL = Object.entries(NOMES);
let versoes = [];
/** `linhas`: [{ versao, itens }], todas as trocas, da mais antiga à mais nova. */
export const guardarOferece = (linhas) => { versoes = linhas.map(({ versao, itens }) => ({ versao, itens: new Map(itens.map((i) => [i.id, i])) })); };
const daVersao = (versao) => (versoes.findLast((v) => versao === undefined || v.versao <= versao) ?? versoes[0])?.itens;
/** O nome naquela versão. Item criado depois dela, em outra cópia da API: o de agora. */
export const nomeDoOferece = (id, versao) => daVersao(versao)?.get(id)?.nome ?? daVersao()?.get(id)?.nome ?? NOMES[id] ?? id;
/** Só os que ainda dá para escolher: "repetir a última" e os modelos não trazem o que foi desligado. */
export const ofereceLigado = (ids = []) => ids.filter((id) => daVersao()?.get(id)?.ligado ?? true);
