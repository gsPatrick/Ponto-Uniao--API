/**
 * As missões de uma lista, com a gente delas, só com as colunas que o formato usa e sem montar modelos.
 * A abertura do aplicativo lê até 200 de uma vez, e montar modelos era quase todo o tempo dela. Quem vai mudar a missão usa `comMissao`.
 * Campo novo em `missao-formato` entra aqui também.
 */
import { QueryTypes } from "sequelize";
import { sequelize } from "../../models/index.js";
import { carregarRegras } from "../regras/regras.service.js";
import { FORA } from "./participacao.service.js";

const MISSAO = `m.id, m.empresa_id AS "empresaId", m.unidade_id AS "unidadeId", m.funcao, m.dia::text AS dia, m.inicio_min AS "inicioMin", m.duracao_min AS "duracaoMin", m.inicio_em AS "inicioEm", m.fuso, m.vagas,
  m.valor_hora_centavos AS "valorHoraCentavos", m.valor_base_centavos AS "valorBaseCentavos", m.adicional, m.notas, m.endereco, m.exige, m.oferece, m.cancelada_em AS "canceladaEm", m.regra_versao AS "regraVersao", m.conteudo_versao AS "conteudoVersao", e.nome AS loja`;
const PESSOA = `p.missao_id AS "missaoId", p.conta_id AS "contaId", p.situacao, p.antes, p.entrada_em AS "entradaEm", p.saida_em AS "saidaEm", p.manual, p.pela_loja AS "pelaLoja", p.horas_ok_em AS "horasOkEm", p.valor_centavos AS "valorCentavos",
  p.atraso_min AS "atrasoMin", p.nota_pessoa AS "notaPessoa", p.nota_pessoa_texto AS "notaPessoaTexto", p.nota_loja AS "notaLoja", p.nota_loja_texto AS "notaLojaTexto", p.extra_min AS "extraMin", p.extra_estado AS "extraEstado",
  p.negada, p.acerto, p.falta_em AS "faltaEm", p.regra_versao AS "regraVersao"`;
const ler = (sql, bind) => sequelize.query(sql, { bind, type: QueryTypes.SELECT });
/** Na ordem dos ids. Veio de SQL, sem o gancho dos models: as versões das regras são carregadas aqui. */
async function juntar(ids, missoes, pessoas, montar) {
  await carregarRegras([...missoes, ...pessoas].map((x) => x.regraVersao));
  const porMissao = Map.groupBy(pessoas, (p) => p.missaoId), achadas = new Map(missoes.map((m) => [m.id, m]));
  return ids.filter((id) => achadas.has(id)).map((id) => { const { loja, ...m } = achadas.get(id); return montar({ ...m, empresa: { nome: loja } }, porMissao.get(id) ?? []); });
}

const OUTRA = { contaId: null, situacao: "reservada" };
/** De quem não é a pessoa vem só que o lugar está ocupado: a tela dela não mostra mais que isso. */
export async function lerParaAutonomo(ids, autonomo) {
  if (!ids.length) return [];
  const { contaId } = autonomo;
  const [missoes, dela] = await Promise.all([
    ler(`SELECT ${MISSAO}, m.latitude, m.longitude, u.nome AS "nomeUnidade", ARRAY(SELECT p.conta_id = $contaId FROM participacoes p WHERE p.missao_id = m.id AND p.situacao <> ALL($fora::text[]) ORDER BY p.criado_em) AS lugares
      FROM missoes m JOIN empresas e ON e.id = m.empresa_id JOIN unidades u ON u.id = m.unidade_id WHERE m.id = ANY($ids::uuid[])`, { ids, contaId, fora: FORA }),
    ler(`SELECT ${PESSOA} FROM participacoes p WHERE p.conta_id = $contaId AND p.missao_id = ANY($ids::uuid[]) ORDER BY p.criado_em`, { ids, contaId }),
  ]);
  return juntar(ids, missoes, dela, ({ nomeUnidade, lugares, ...m }, partes) => {
    const eu = partes.find((p) => !FORA.includes(p.situacao));
    return { ...m, unidade: { nome: nomeUnidade }, participacoes: [...partes.filter((p) => p !== eu), ...lugares.map((minha) => (minha && eu ? { ...eu, autonomo } : OUTRA))] };
  });
}
/** Para a loja, com a equipe inteira e o código da entrada. */
export async function lerParaEmpresa(ids) {
  if (!ids.length) return [];
  const [missoes, equipe] = await Promise.all([
    ler(`SELECT ${MISSAO}, m.codigo_cifrado AS "codigoCifrado", m.publicada_por_nome AS "publicadaPorNome", m.criado_em AS "criadoEm", m.lote, m.paga_antes AS "pagaAntes", m.taxa_pct AS "taxaPct", m.sobra_em AS "sobraEm"
      FROM missoes m JOIN empresas e ON e.id = m.empresa_id WHERE m.id = ANY($ids::uuid[])`, { ids }),
    ler(`SELECT ${PESSOA}, a.nome FROM participacoes p JOIN autonomos a ON a.conta_id = p.conta_id WHERE p.missao_id = ANY($ids::uuid[]) ORDER BY p.criado_em`, { ids }),
  ]);
  return juntar(ids, missoes, equipe, (m, partes) => ({ ...m, participacoes: partes.map(({ nome, ...p }) => ({ ...p, autonomo: { nome } })) }));
}
