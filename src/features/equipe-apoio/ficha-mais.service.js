/** O resto da ficha: o que a tela mostra além da situação da conta. */
import { QueryTypes } from "sequelize";
import { funcao } from "../../config/funcoes.js";
import { Gestor, sequelize } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { conteudoAtual } from "../conteudo/conteudo-atual.service.js";
import { resumoDasNotas } from "../avaliacoes/avaliacoes-listar.service.js";
import { estadoDaProcuracao } from "../documentos/procuracao.service.js";
import { listarFaltas } from "../equipe-missoes/faltas.service.js";
import { fotosParaEquipe } from "../fotos/foto-endereco.service.js";
import { linhasDeSaldo } from "../saldo/saldo-geral.service.js";

const consultar = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
/** Map CEP → "Novo Hamburgo, RS". Vazio enquanto o serviço de CEP não respondeu. */
export async function cidadesDe(ceps) {
  const so = [...new Set(ceps.map((c) => (c ?? "").replace(/\D/g, "")).filter(Boolean))];
  const linhas = so.length ? await consultar("SELECT cep, cidade, uf FROM posicoes_cep WHERE cep IN (:so) AND cidade <> ''", { so }) : [], de = new Map(linhas.map((l) => [l.cep, [l.cidade, l.uf].filter(Boolean).join(", ")]));
  return (cep) => de.get((cep ?? "").replace(/\D/g, "")) ?? "";
}
/** As notas das lojas que a pessoa contestou, também as já respondidas. Retirada, as estrelas vêm da auditoria: na missão já não estão. */
const NOTAS = `SELECT c.id, c.motivo, c.situacao, c.criado_em AS em, e.nome AS loja, coalesce(p.nota_pessoa, (SELECT (u.detalhe->>'estrelas')::int FROM auditoria u WHERE u.alvo = p.id::text AND u.acao = 'nota.retirar' AND u.detalhe->>'lado' = 'pessoa' ORDER BY u.em DESC LIMIT 1)) AS estrelas
  FROM contestacoes c JOIN participacoes p ON p.id = c.participacao_id JOIN missoes m ON m.id = p.missao_id JOIN empresas e ON e.id = m.empresa_id WHERE c.tipo = 'nota' AND c.empresa_id IS NULL AND p.conta_id = :id ORDER BY c.criado_em DESC, c.id LIMIT 50`;
/** `funcoes`: as que escolheu no cadastro e as que já fez, com quantas. `ultimasFaltas`: as 10 mais novas; todas em /missoes/faltas?conta=. */
export async function maisDaPessoa(conta, autonomo) {
  const { id } = conta;
  const [fotos, cidade, nota, faltas, notas, feitas, [dinheiro]] = await Promise.all([
    fotosParaEquipe([id]), cidadesDe([autonomo.cep]), resumoDasNotas({ contaId: id }), listarFaltas({ conta: id, busca: "", limite: 10, cursor: 0 }),
    consultar(NOTAS, { id }),
    consultar("SELECT m.funcao, count(*)::int AS n FROM participacoes p JOIN missoes m ON m.id = p.missao_id WHERE p.conta_id = :id AND p.situacao = 'finalizada' GROUP BY 1", { id }),
    consultar(`SELECT (SELECT coalesce(sum(centavos), 0) FROM repasses WHERE conta_id = :id AND situacao = 'pago')::bigint AS recebido,
      (SELECT coalesce(sum(g.centavos), 0) FROM ganhos g WHERE g.conta_id = :id AND g.repasse_id IS NULL AND EXISTS (SELECT 1 FROM retencoes r WHERE r.ganho_id = g.id AND r.situacao IN ('analise','contestado')))::bigint AS retido`, { id }),
  ]);
  const quantas = new Map(feitas.map((l) => [l.funcao, l.n])), funcoes = [...new Set([...(conta.preferencias?.funcoes ?? []), ...quantas.keys()])];
  return {
    foto: fotos.get(id) ?? "", cidade: cidade(autonomo.cep), funcoes: funcoes.map((f) => ({ id: f, nome: funcao(f)?.nome ?? f, feitas: quantas.get(f) ?? 0 })).sort((a, b) => b.feitas - a.feitas || a.nome.localeCompare(b.nome, "pt-BR")),
    nota: { media: nota.media, quantas: nota.total }, ultimasFaltas: faltas.itens, notasContestadas: notas, retido: reais(dinheiro.retido), recebido: reais(dinheiro.recebido),
  };
}
/** `reservado` é o mesmo de /dinheiro/saldos. `procuracao` só vem em quem usa a conta com ela. `conta` nula: o convite ainda não foi aceito. */
export async function maisDaEmpresa(empresa, unidades) {
  const [{ linhas }, casas, gestores, { opcoes }] = await Promise.all([
    linhasDeSaldo({ situacao: "todas", ordem: "nome", empresa: empresa.id, busca: "", limite: 1000, cursor: 0 }),
    consultar("SELECT id, cep, endereco FROM unidades WHERE empresa_id = :id ORDER BY removida_em IS NOT NULL, criado_em", { id: empresa.id }),
    Gestor.findAll({ where: { empresaId: empresa.id, removidoEm: null }, order: [["criadoEm", "ASC"], ["id", "ASC"]] }), conteudoAtual(),
  ]);
  const cidade = await cidadesDe(casas.map((c) => c.cep)), onde = new Map(casas.map((c) => [c.id, c])), reservado = new Map(linhas.map((l) => [l.id, l.reservado])), nomes = new Map(casas.map((c) => [c.id, unidades.find((u) => u.id === c.id)?.name ?? ""]));
  const procuracao = gestores.some((g) => g.vinculo === "procurador") ? await estadoDaProcuracao({ empresaId: empresa.id }) : null;
  return {
    cidade: casas.map((c) => cidade(c.cep)).find(Boolean) ?? "", segmento: { id: empresa.segmento, nome: opcoes.segmentos.find((s) => s.id === empresa.segmento)?.nome ?? empresa.segmento },
    unidades: unidades.map((u) => ({ ...u, endereco: onde.get(u.id).endereco, cidade: cidade(onde.get(u.id).cep), reservado: reais(reservado.get(u.id) ?? 0) })),
    gestores: gestores.map((g) => ({ id: g.id, conta: g.contaId, nome: g.nome, email: g.email, papel: g.papel, vinculo: g.vinculo, unidade: g.unidadeId ? { id: g.unidadeId, nome: nomes.get(g.unidadeId) } : null, desde: g.aceitoEm, procuracao: g.vinculo === "procurador" ? procuracao : null })),
  };
}
