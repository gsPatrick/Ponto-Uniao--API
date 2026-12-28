/** Pedaços de SQL e de texto que os relatórios das três áreas dividem. Usam os apelidos `m` (missoes), `p` (participacoes) e `a` (autonomos). */
import { funcao } from "../../config/funcoes.js";
import { brl as emReais, contar, data, horas, juntar } from "../../templates/pdf/_escrever.js";
import { reais } from "../../utils/horas.js";
import { Valor } from "../../utils/planilha.js";
import { diaEm, horaTexto } from "../../utils/tempo.js";
import { SEM_CULPA } from "../participacao/participacao.service.js";

export { contar, data, horas, juntar };
export const brl = (centavos) => emReais(reais(centavos ?? 0));
export const dinheiro = (centavos) => new Valor(centavos ?? 0);
export const nomeDaFuncao = (id) => funcao(id)?.nome ?? "Outra função";
export const horario = (l) => `${horaTexto(l.inicio_min)} às ${horaTexto(l.inicio_min + l.duracao_min)}`;
export const diaDe = (quando) => (quando ? diaEm(new Date(quando)) : "");
export const estrelas = (n) => contar(n, "estrela", "estrelas");
export const nota = (n) => (n ? Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "Sem nota");

export const LOCAL = (campo) => `(${campo} AT TIME ZONE 'America/Sao_Paulo')::date`;
export const ENTRE = (campo) => `${campo} BETWEEN :de AND :ate`;
export const PESSOA = "coalesce(nullif(a.nome, ''), 'Pessoa sem nome')";
/** Horas pagas, a partir do valor: a mesma conta das telas. */
export const HORAS = (centavos) => `(${centavos}::numeric / nullif(m.valor_hora_centavos, 0))`;

/** O que aconteceu com cada lugar. A loja nunca recebe `cancelou` nem `perdeu`; quem saiu sem culpa não entra em lista nenhuma. */
export const PRESENCA = `CASE WHEN p.situacao IN ('finalizada','analise','presente') THEN 'veio' WHEN p.situacao = 'falta' THEN 'faltou' WHEN p.situacao = 'barrada' THEN 'barrada'
  WHEN p.situacao = 'saiu' THEN 'cancelou' WHEN p.situacao = 'perdeu' THEN 'perdeu' ELSE 'marcada' END`;
export const COM_CULPA = `NOT (p.situacao = 'perdeu' AND coalesce(p.antes, '') IN (${SEM_CULPA.map((s) => `'${s}'`).join(",")}))`;
export const VEIO = [["veio", "Compareceu"], ["faltou", "Faltou"], ["barrada", "Não entrou na loja"], ["marcada", "Marcada"]];
export const VEIO_OU_SAIU = [...VEIO, ["cancelou", "Cancelou"], ["perdeu", "Perdeu o lugar"]];
export const TOM_DA_PRESENCA = { veio: "certo", marcada: "espera" };

export const MISSAO = `CASE WHEN m.cancelada_em IS NOT NULL THEN 'cancelada' WHEN m.fim_em <= :agora THEN 'encerrada' WHEN m.inicio_em <= :agora THEN 'acontecendo' ELSE 'proxima' END`;
export const NA_MISSAO = [["proxima", "Próxima"], ["acontecendo", "Acontecendo"], ["encerrada", "Encerrada"], ["cancelada", "Cancelada"]];
export const TOM_DA_MISSAO = { encerrada: "certo", acontecendo: "espera", proxima: "espera" };
export const LUGARES = "(SELECT count(*) FROM participacoes p WHERE p.missao_id = m.id AND p.situacao NOT IN ('saiu','perdeu'))::int";
export const MOVIMENTOS = [["recarga", "Recarga"], ["missao", "Missão"], ["estorno", "Estorno"], ["devolucao", "Devolução"], ["ajuste", "Ajuste"]];
export const PAGAMENTOS = [["pago", "Recebido"], ["enviando", "A caminho"]];
