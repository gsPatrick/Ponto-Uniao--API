/** Cria o aviso na mesma transação da ação: se ela não vale, o aviso não sai. */
import { randomUUID } from "node:crypto";
import { QueryTypes } from "sequelize";
import { Evento, sequelize } from "../../models/index.js";
import { cadaUm } from "../../utils/cada-um.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";
import { montarEvento, semAcusacao } from "./avisos-textos.service.js";

export const CANAL = "ponto";
/** Diz a quem está com a tela aberta que algo mudou. Só ids: quem recebe busca o resto com a própria permissão. */
export const mudou = (dados, transaction) => sequelize.query("SELECT pg_notify(:canal, :dados)", { replacements: { canal: CANAL, dados: JSON.stringify(dados) }, type: QueryTypes.SELECT, transaction });

/**
 * Destino: `conta` (a pessoa) ou `empresa` + `unidade` + `permissao` (quem pode agir).
 * `modelo` é um aviso de config/conteudo/avisos.js, e `dados`, o que entra nos {dados} dele. O texto é o que a equipe escreveu.
 * Sem `modelo`, vão `tipo`, `titulo` e `texto` prontos: só os testes da entrega usam.
 * `chave` impede repetir: tarefa que roda duas vezes avisa uma. Nunca ponha valor, documento ou código no texto.
 */
export const avisar = (aviso, transaction) => avisarVarios([aviso], transaction);

/** Muitos de uma vez: uma gravação e um recado só, em vez de dois por pessoa. */
export async function avisarVarios(lista, transaction) {
  if (!lista.length) return;
  const linhas = [];
  for (const { conta, empresa, unidade, permissao, modelo, dados, tipo, titulo, texto = "", missao, chave } of lista) {
    // O aviso é guardado mesmo com todos os canais desligados: a `chave` impede a tarefa de tentar de novo, e fica o histórico.
    const pronto = modelo ? await montarEvento(modelo, dados, transaction) : { tipo, titulo: semAcusacao(titulo), texto: semAcusacao(texto) };
    linhas.push({ id: randomUUID(), contaId: conta ?? null, empresaId: empresa ?? null, unidadeId: unidade ?? null, permissao: permissao ?? null, ...pronto, missaoId: missao ?? null, chave: chave ?? null, em: agora() });
  }
  await Evento.bulkCreate(linhas, { ignoreDuplicates: true, transaction });
  const recados = linhas.map((l, i) => { const { conta, empresa, unidade, permissao, missao } = lista[i]; return JSON.stringify({ conta, empresa, unidade, permissao, missao, evento: l.id }); });
  await sequelize.query("SELECT count(pg_notify(:canal, r)) FROM unnest(ARRAY[:recados]::text[]) r", { replacements: { canal: CANAL, recados }, type: QueryTypes.SELECT, transaction });
}

const TURMA = 200;
/** Para as tarefas: grava em turmas. Se uma turma falha, vai um por um, e o erro de um não segura os outros. Devolve quantos. */
export async function avisarEmTurmas(lista) {
  const separados = [];
  for (let i = 0; i < lista.length; i += TURMA) {
    const turma = lista.slice(i, i + TURMA);
    try { await sequelize.transaction((t) => avisarVarios(turma, t)); } catch (e) { log.warn({ quantos: turma.length, motivo: e.message }, "a turma de avisos falhou; vai um por um"); separados.push(...turma); }
  }
  return lista.length - separados.length + await cadaUm(separados, (a) => sequelize.transaction((t) => avisar(a, t)));
}
