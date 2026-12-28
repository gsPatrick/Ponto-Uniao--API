/** A fatura, o comprovante e os gastos do mês para baixar. */
import { funcao } from "../../config/funcoes.js";
import { Unidade } from "../../models/index.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { verCnpj } from "../../utils/documentos.js";
import { reais } from "../../utils/horas.js";
import { montarPdf } from "../../utils/papel-pdf.js";
import { agora } from "../../utils/relogio.js";
import { diaEm, mesDe } from "../../utils/tempo.js";
import { comTaxaSql, FEITA, GANHO } from "../../utils/valor-sql.js";
import { assinatura, nomeDaTaxa } from "../conteudo/emissor.service.js";
import { consulta } from "./faturas-lista.service.js";
import { papel } from "./faturas-papel.service.js";

export async function faturaPdf(gestor, id) {
  const dados = await papel(gestor, id, false);
  return { nome: `fatura-${dados.fatura.key}.pdf`, conteudo: await montarPdf("fatura", dados) };
}
export async function reciboPdf(gestor, id) {
  const dados = await papel(gestor, id, true);
  return { nome: `comprovante-${dados.fatura.key}.pdf`, conteudo: await montarPdf("comprovante", dados) };
}
/** alcance: { empresaId, unidadeId? }, já conferido. Sem mês, o de agora. */
export async function gastosPdf(gestor, { empresaId, unidadeId }, mes = mesDe(diaEm(agora()))) {
  const { empresa: e } = gestor;
  const [linhas, base, nomeTaxa, unidade] = await Promise.all([
    consulta(`SELECT m.dia, m.funcao, m.unidade_id AS unidade, u.nome AS loja, coalesce(a.nome, 'Pessoa de uma missão antiga') AS nome, ${GANHO} AS centavos, ${comTaxaSql(GANHO)} AS total, (${GANHO})::numeric::float8 / m.valor_hora_centavos AS horas, p.horas_ok_em IS NOT NULL AS ok
      FROM missoes m JOIN participacoes p ON p.missao_id = m.id AND ${FEITA} JOIN unidades u ON u.id = m.unidade_id LEFT JOIN autonomos a ON a.conta_id = p.conta_id
      WHERE m.empresa_id = :empresaId AND m.cancelada_em IS NULL AND to_char(m.dia, 'YYYY-MM') = :mes ${unidadeId ? "AND m.unidade_id = :unidadeId" : ""} ORDER BY u.nome, u.id, m.inicio_em, a.nome`, { empresaId, unidadeId, mes }),
    assinatura("gastos"), nomeDaTaxa(), unidadeId ? Unidade.findOne({ where: { id: unidadeId, empresaId }, attributes: ["nome"] }) : null,
  ]);
  const [pessoas, total] = ["centavos", "total"].map((k) => linhas.reduce((t, l) => t + Number(l[k]), 0)), unidades = new Map();
  for (const l of linhas) { const u = unidades.get(l.unidade) ?? { id: l.unidade, nome: l.loja, centavos: 0 }; u.centavos += Number(l.centavos); unidades.set(l.unidade, u); }
  const conteudo = await montarPdf("gastos", {
    empresa: { nome: e.nome, razao: e.razao, cnpj: verCnpj(e.cnpj ?? "") }, mes: nomeDoMes(mes), unidade: unidade?.nome, emitido: diaEm(agora()), papel: { ...base, nomeDaTaxa: nomeTaxa },
    unidades: [...unidades.values()].map((u) => ({ id: u.id, nome: u.nome, valor: reais(u.centavos) })),
    linhas: linhas.map((l) => ({ dia: l.dia, nome: l.nome, funcao: funcao(l.funcao)?.nome ?? l.funcao, horas: l.horas, valor: reais(l.centavos), unidadeId: l.unidade, ok: l.ok })),
    soma: { pay: reais(pessoas), fee: reais(total - pessoas), total: reais(total) },
  });
  return { nome: `gastos-${mes}.pdf`, conteudo };
}
