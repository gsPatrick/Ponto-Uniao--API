/** Igual a copy.js do front: o Responsável leva a empresa; outro gestor leva só o próprio cadastro e a parte que cuida. O código de entrada nunca vai. */
import { pode } from "../../middlewares/perfil.js";
import { Autonomo, Missao } from "../../models/index.js";
import { reais } from "../../utils/horas.js";
import { momentoEm } from "../../utils/tempo.js";
import { empresaBase, verCobranca } from "../empresa-conta/empresa-base.service.js";
import { consulta } from "../ganhos/ganhos-lista.service.js";
import { paraEmpresa } from "../participacao/missao-formato.service.js";
import { COM_GENTE } from "../participacao/participacao.service.js";
import { apoioBase } from "../suporte/apoio-base.service.js";

const daUnidade = (g, campo) => (g.unidadeId ? `AND ${campo} = :unidadeId` : "");
async function dinheiro(g) {
  const alcance = { empresaId: g.empresaId, unidadeId: g.unidadeId };
  const [faturas, itens, saldos, movimentos] = await Promise.all([
    consulta(`SELECT f.id, f.competencia, f.vencimento, f.total_centavos, f.taxa_centavos, f.situacao, f.metodo, f.unidade_id FROM faturas f WHERE f.empresa_id = :empresaId ${daUnidade(g, "f.unidade_id")} ORDER BY f.competencia DESC`, alcance),
    consulta(`SELECT i.fatura_id, i.missao_id, m.dia, m.funcao, m.unidade_id, i.minutos, i.centavos, i.texto FROM fatura_itens i JOIN faturas f ON f.id = i.fatura_id JOIN missoes m ON m.id = i.missao_id WHERE f.empresa_id = :empresaId ${daUnidade(g, "f.unidade_id")} ORDER BY m.dia`, alcance),
    consulta(`SELECT u.id, coalesce(sum(v.centavos), 0)::bigint AS centavos FROM unidades u LEFT JOIN movimentos v ON v.unidade_id = u.id WHERE u.empresa_id = :empresaId ${daUnidade(g, "u.id")} GROUP BY u.id`, alcance),
    consulta(`SELECT v.id, v.unidade_id, v.tipo, v.centavos, v.por, v.em, v.texto, v.detalhe, v.missao_id FROM movimentos v JOIN unidades u ON u.id = v.unidade_id WHERE u.empresa_id = :empresaId ${daUnidade(g, "u.id")} ORDER BY v.em DESC`, alcance),
  ]);
  const porFatura = new Map(faturas.map((f) => [f.id, []]));
  for (const i of itens) porFatura.get(i.fatura_id).push({ mission: i.missao_id, date: i.dia, role: i.funcao, unit: i.unidade_id, hours: Math.round((i.minutos / 60) * 100) / 100, pay: reais(i.centavos), text: i.texto });
  return {
    faturas: faturas.map((f) => ({ id: f.id, competencia: f.competencia, vencimento: f.vencimento, total: reais(f.total_centavos), taxa: reais(f.taxa_centavos), status: f.situacao === "paga" ? "Paga" : "Em aberto", method: f.metodo, unidade: f.unidade_id ?? "", items: porFatura.get(f.id) })),
    saldo: Object.fromEntries(saldos.map((s) => [s.id, reais(s.centavos)])),
    movimentos: movimentos.map((v) => ({ id: v.id, unit: v.unidade_id, kind: v.tipo, value: reais(v.centavos), by: v.por, at: momentoEm(new Date(v.em)), text: v.texto, detail: v.detalhe, mission: v.missao_id })),
  };
}
export async function copiaEmpresa(conta, gestor) {
  const { favorites, blocked, ...configuracoes } = await empresaBase(gestor);
  if (!pode(gestor, "conta")) return {
    gestor: { id: gestor.id, nome: gestor.nome, email: conta.email, papel: gestor.papel }, preferencias: conta.preferencias, unidades: configuracoes.unidades,
    ...(pode(gestor, "dinheiro") && { cobranca: verCobranca(gestor.empresa, gestor), ...(await dinheiro(gestor)) }),
  };
  const [apoio, missoes, contas, pessoas] = await Promise.all([
    apoioBase(conta, { gestor }), Missao.findAll({ where: { empresaId: gestor.empresaId }, include: COM_GENTE, order: [["inicioEm", "DESC"]] }), dinheiro(gestor),
    Autonomo.findAll({ where: { contaId: [...favorites, ...blocked] }, attributes: ["contaId", "nome"] }),
  ]);
  const nomes = new Map(pessoas.map((p) => [p.contaId, p.nome]));
  const gente = (ids) => ids.map((id) => ({ id, nome: nomes.get(id) ?? "" }));
  return {
    configuracoes: { ...conta.preferencias, ...configuracoes, ...apoio }, missoes: missoes.map((m) => { const { code, ...dela } = paraEmpresa(m); return dela; }),
    ...contas, favoritos: gente(favorites), naoRecebe: gente(blocked),
  };
}
