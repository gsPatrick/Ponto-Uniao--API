/** Cria o aviso na mesma transação da ação: se ela não vale, o aviso não sai. */
import { QueryTypes } from "sequelize";
import { Evento, sequelize } from "../../models/index.js";
import { agora } from "../../utils/relogio.js";

export const CANAL = "ponto";
/** Diz a quem está com a tela aberta que algo mudou. Só ids: quem recebe busca o resto com a própria permissão. */
export const mudou = (dados, transaction) => sequelize.query("SELECT pg_notify(:canal, :dados)", { replacements: { canal: CANAL, dados: JSON.stringify(dados) }, type: QueryTypes.SELECT, transaction });

/**
 * Destino: `conta` (a pessoa) ou `empresa` + `unidade` + `permissao` (quem pode agir).
 * `chave` impede repetir: tarefa que roda duas vezes avisa uma. Nunca ponha valor, documento ou código no texto.
 */
export async function avisar({ conta, empresa, unidade, permissao, tipo, titulo, texto = "", missao, chave }, transaction) {
  const [evento] = await Evento.bulkCreate([{
    contaId: conta ?? null, empresaId: empresa ?? null, unidadeId: unidade ?? null, permissao: permissao ?? null,
    tipo, titulo, texto, missaoId: missao ?? null, chave: chave ?? null, em: agora(),
  }], { ignoreDuplicates: true, transaction });
  await mudou({ conta, empresa, unidade, permissao, missao, evento: evento.id }, transaction);
}
