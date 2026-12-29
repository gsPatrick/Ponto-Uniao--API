/**
 * O que espera a equipe. Contadores (/painel e /filas) e agenda saem desta lista: os filtros são os mesmos das listas de cada tela.
 * de: de onde vem. desde: a data que conta. valor: em centavos. dentro: já contada em outra fila; fica fora da agenda.
 * quem: letra + id de quem a tela mostra: p pessoa, e empresa, c cadastro, g gestor, t turma.
 * prazo: de lei, de outra regra ou de data combinada. As filas com `regra` têm um prazo interno, que a equipe liga no painel e começa desligado: sem ele, a tela diz há quanto tempo espera.
 * chegou: quando o caso passou a esperar a equipe, se não for `desde`. O prazo é o da regra que valia nessa hora. id: o mesmo da lista. ate: o contador também devolve o prazo mais perto.
 */
import { SEM_VINCULO } from "../equipe-pessoas/vinculos.service.js";
import { COM_ALERTA } from "../pagamentos/chave-alerta.service.js";
import { FILAS_DE_PIX } from "../pagamentos/pix-filas.js";

const VIVA = "FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE m.cancelada_em IS NULL AND";
const pedidos = (grupo) => `FROM pedidos x WHERE x.apagado_em IS NULL AND x.situacao IN ('enviado','atendimento') AND x.grupo = '${grupo}'`;
const pix = (nome) => `FROM repasses r JOIN autonomos a ON a.conta_id = r.conta_id WHERE ${FILAS_DE_PIX[nome]}`;
/** Um dia vence no fim dele, em Brasília. */
const fimDo = (dia) => `((${dia} + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo' - interval '1 millisecond')`;
const PESSOA = "'p' || x.conta_id", DO_PIX = { valor: "r.centavos", quem: "'p' || r.conta_id", alerta: COM_ALERTA };
const PESSOA_OU_EMPRESA = "coalesce('e' || x.empresa_id, 'p' || x.conta_id)";
/** Publicação à espera, denunciada ou contestada, uma vez cada. As mesmas de GET /comunidade/fila. */
const aberta = (tabela, campo) => `EXISTS (SELECT 1 FROM ${tabela} d WHERE d.${campo} = i.id AND d.situacao = 'aberta')`;
const primeira = (tabela, campo) => `(SELECT min(d.em) FROM ${tabela} d WHERE d.${campo} = i.id AND d.situacao = 'aberta')`;
const NA_COMUNIDADE = (campo) => `i.id, i.conta_id, i.criado_em, coalesce(least(${primeira("comunidade_denuncias", campo)}, ${primeira("comunidade_contestacoes", campo)}), i.criado_em) AS chegou`;
const COMUNIDADE = `FROM (SELECT ${NA_COMUNIDADE("item_id")} FROM comunidade_itens i WHERE i.situacao = 'analise' OR ${aberta("comunidade_denuncias", "item_id")} OR ${aberta("comunidade_contestacoes", "item_id")}
  UNION ALL SELECT ${NA_COMUNIDADE("perfil_id")} FROM comunidade_perfis i WHERE ${aberta("comunidade_denuncias", "perfil_id")} OR ${aberta("comunidade_contestacoes", "perfil_id")}) x WHERE true`;

/** O caso volta a esperar a cada vez que a pessoa ou a loja discorda. */
const CHEGOU = (acao) => `coalesce((SELECT max(h.em) FROM participacao_historico h WHERE h.participacao_id = p.id AND h.acao = '${acao}'), p.atualizado_em)`;
/** Cada troca de prazo e a hora dela. Vai no WITH de toda consulta que usa o `prazo` destas filas. */
export const TROCAS_DE_PRAZO = `trocas_de_prazo AS MATERIALIZED (SELECT v.versao, v.em, m->>'regra' AS regra, (m->>'depois')::numeric AS horas FROM regras_versoes v, jsonb_array_elements(v.mudancas) m WHERE m->>'regra' ~ '^PRAZO_[A-Z_]+_H$')`;
/** Horas corridas, da regra que valia quando chegou. Trocar depois não mexe no que já esperava. 0 é sem prazo. */
const pelaRegra = (regra, chegou) => `(${chegou} + (SELECT nullif(tp.horas, 0) FROM trocas_de_prazo tp WHERE tp.regra = '${regra}' AND tp.em <= ${chegou} ORDER BY tp.versao DESC LIMIT 1) * interval '1 hour')`;

export const FILAS = {
  cadastros: { acao: "Analisar cadastro", de: "FROM cadastros x WHERE x.status = 'analise'", desde: "x.enviado_em", quem: "'c' || x.conta_id", id: "x.conta_id", regra: "PRAZO_CADASTROS_H" },
  revisoes: { acao: "Rever cadastro", de: "FROM cadastros x WHERE x.status = 'recusado' AND x.revisao", desde: "x.enviado_em", quem: "'c' || x.conta_id", id: "x.conta_id", regra: "PRAZO_REVISOES_H", chegou: "coalesce(x.revisao_em, x.atualizado_em)" },
  documentos: { acao: "Conferir documento", de: "FROM documentos x WHERE x.situacao = 'analise'", desde: "x.enviado_em", quem: PESSOA, id: "x.id", regra: "PRAZO_DOCUMENTOS_H" },
  // O prazo foi gravado no envio, pela regra CARTEIRA_ANALISE_DIAS daquele dia.
  carteiras: { acao: "Conferir carteira de trabalho", de: "FROM carteiras x WHERE x.situacao = 'analise'", desde: "x.enviada_em", quem: PESSOA, id: "x.id", prazo: fimDo("x.ate") },
  alertas: { acao: "Decidir conta em verificação", de: "FROM alertas x WHERE x.situacao = 'aberto'", desde: "x.aberto_em", quem: PESSOA_OU_EMPRESA, id: "x.id", regra: "PRAZO_ALERTAS_H" },
  vinculos: { acao: "Definir ligação com a empresa", de: SEM_VINCULO, desde: "g.criado_em", quem: "'g' || g.id", id: "g.id", regra: "PRAZO_VINCULOS_H", chegou: "coalesce(g.aceito_em, g.criado_em)" },
  turmas: { acao: "Marcar presença da turma", de: "FROM turmas t WHERE t.cancelada_em IS NULL AND t.fim_em <= :agora AND EXISTS (SELECT 1 FROM turma_inscricoes i WHERE i.turma_id = t.id AND i.situacao = 'inscrita')", desde: "t.fim_em", quem: "'t' || t.id", id: "t.id", regra: "PRAZO_TURMAS_H" },
  horas: { acao: "Decidir horas em desacordo", de: `${VIVA} p.situacao = 'analise' AND p.acerto->>'stage' = 'revisao'`, desde: "p.atualizado_em", quem: "'p' || p.conta_id", id: "p.id", regra: "PRAZO_HORAS_H", chegou: CHEGOU("pediu-revisao") },
  negadas: { acao: "Decidir entrada negada", de: `${VIVA} p.situacao = 'barrada' AND p.negada->>'stage' = 'revisao'`, desde: "p.atualizado_em", quem: "'p' || p.conta_id", id: "p.id", regra: "PRAZO_NEGADAS_H", chegou: CHEGOU("negada.discordar") },
  suspensoes: { acao: "Analisar justificativa de falta", de: "FROM suspensoes s JOIN participacoes p ON p.id = s.participacao_id WHERE s.encerrada_em IS NULL AND jsonb_typeof(s.justificativa) = 'object'", desde: "s.atualizado_em", quem: "'p' || p.conta_id", id: "s.id", regra: "PRAZO_SUSPENSOES_H", chegou: "coalesce(s.justificada_em, s.atualizado_em)" },
  contestacoes: { acao: "Responder valor contestado", de: "FROM contestacoes x WHERE x.tipo IN ('ganho','fatura') AND x.situacao = 'analise'", desde: "x.criado_em", quem: PESSOA_OU_EMPRESA, id: "x.id", regra: "PRAZO_CONTESTACOES_H" },
  avaliacoes: { acao: "Decidir nota contestada", de: "FROM contestacoes x WHERE x.tipo = 'nota' AND x.situacao = 'analise'", desde: "x.criado_em", quem: PESSOA_OU_EMPRESA, id: "x.id", regra: "PRAZO_AVALIACOES_H" },
  retidos: { acao: "Decidir valor retido", de: "FROM retencoes x JOIN ganhos g ON g.id = x.ganho_id WHERE x.situacao IN ('analise','contestado')", desde: "x.criado_em", quem: "'p' || g.conta_id", id: "x.id", regra: "PRAZO_RETIDOS_H", chegou: "CASE WHEN x.situacao = 'contestado' THEN x.atualizado_em ELSE x.criado_em END" },
  suporte: { acao: "Responder suporte", de: pedidos("suporte"), desde: "x.atualizado_em", quem: PESSOA, id: "x.id", regra: "PRAZO_SUPORTE_H", chegou: "coalesce(x.espera_desde, x.criado_em)" },
  lgpd: { acao: "Responder pedido de dados", de: pedidos("lgpd"), desde: "x.criado_em", quem: PESSOA, prazo: fimDo("x.prazo") }, // gravado no pedido; o teto é o da lei
  seguro: { acao: "Responder relato de acidente", de: pedidos("seguro"), desde: "x.criado_em", quem: PESSOA, id: "x.id", regra: "PRAZO_SEGURO_H", chegou: "coalesce(x.espera_desde, x.criado_em)" },
  contas: { acao: "Responder pedido da conta", de: pedidos("conta"), desde: "x.criado_em", quem: PESSOA, id: "x.id", regra: "PRAZO_CONTAS_H", chegou: "coalesce(x.espera_desde, x.criado_em)" },
  recargas: { acao: "Conferir recarga", de: "FROM cobrancas x WHERE x.fatura_id IS NULL AND x.informada_em IS NOT NULL AND x.situacao IN ('aberta','vencida')", desde: "x.informada_em", valor: "x.centavos", quem: "'e' || x.empresa_id", id: "x.id", regra: "PRAZO_RECARGAS_H" },
  pixDaSemana: { acao: "Fazer Pix da semana", de: pix("pixDaSemana"), desde: "r.criado_em", ...DO_PIX, prazo: fimDo("r.dia") },
  antecipacoes: { acao: "Pagar antecipação", de: pix("antecipacoes"), desde: "r.criado_em", ...DO_PIX, prazo: "r.previsto_em", ate: true },
  pixComAlerta: { acao: "Conferir chave Pix", de: pix("pixComAlerta"), desde: "r.criado_em", ...DO_PIX, dentro: true },
  pixParados: { acao: "Ver Pix parado", de: pix("pixParados"), desde: "r.espera_desde", ...DO_PIX, prazo: `CASE WHEN r.tipo = 'antecipado' THEN r.previsto_em ELSE ${fimDo("r.dia")} END` },
  pixComFalha: { acao: "Reenviar Pix que falhou", de: pix("pixComFalha"), desde: "r.criado_em", ...DO_PIX, id: "r.id", regra: "PRAZO_PIX_FALHOU_H", chegou: "coalesce((SELECT max(u.em) FROM auditoria u WHERE u.acao = 'pix.falhou' AND u.alvo = r.id::text), r.atualizado_em)" },
  faturasVencidas: { acao: "Cobrar fatura vencida", de: "FROM faturas x WHERE x.situacao = 'aberta' AND x.vencimento < :hoje", desde: "x.vencimento::timestamptz", valor: "x.total_centavos", quem: "'e' || x.empresa_id", prazo: fimDo("x.vencimento") },
  encerramentos: { acao: "Tratar encerramento", de: "FROM empresas x WHERE x.encerramento_pedido_em IS NOT NULL AND x.encerrada_em IS NULL", desde: "x.encerramento_pedido_em", quem: "'e' || x.id", id: "x.id", regra: "PRAZO_ENCERRAMENTOS_H" },
  comunidade: { acao: "Ler publicação", de: COMUNIDADE, desde: "x.criado_em", quem: PESSOA, id: "x.id", regra: "PRAZO_COMUNIDADE_H", chegou: "x.chegou" },
  camisetas: { acao: "Enviar camiseta", de: "FROM camisetas x WHERE x.estado IN ('analise','pagamento','pedida','separada')", desde: "x.criado_em", quem: PESSOA, id: "x.id", regra: "PRAZO_CAMISETAS_H" },
  dicas: { acao: "Revisar dica", de: "FROM dicas x WHERE x.situacao = 'analise'", desde: "x.criado_em", quem: PESSOA, id: "x.id", regra: "PRAZO_DICAS_H" },
};
for (const f of Object.values(FILAS)) if (f.regra) Object.assign(f, { prazo: pelaRegra(f.regra, f.chegou ?? f.desde), ate: true });
