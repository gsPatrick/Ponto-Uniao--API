/** O que vai para o papel e para as planilhas. O desenho continua no front (`billPaper`, `receiptPaper`). */
import { funcao } from "../../config/funcoes.js";
import { Fatura, Unidade } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { verCnpj } from "../../utils/documentos.js";
import { paraCentavos } from "../../utils/horas.js";
import { planilha, Valor } from "../../utils/planilha.js";
import { horaTexto } from "../../utils/tempo.js";
import { comTaxaSql, FEITA, GANHO } from "../../utils/valor-sql.js";
import { acharFatura, consulta, filtroFaturas, itensDe, RECENTES, telasDe, visiveis } from "./faturas-lista.service.js";

export const nomesUnidades = async (empresaId) => new Map((await Unidade.findAll({ where: { empresaId }, attributes: ["id", "nome"] })).map((u) => [u.id, u.nome]));

/** `fatura` e `empresa` são os dois argumentos que as funções de papel do front recebem. */
export async function papel(gestor, id, recibo) {
  const f = await acharFatura(gestor, id);
  if (recibo && f.situacao !== "paga") throw naoPermitido("nao-paga", "O comprovante sai depois do pagamento.");
  const { empresa } = gestor;
  const [[fatura], nomes] = await Promise.all([telasDe([f]), nomesUnidades(gestor.empresaId)]);
  return { fatura, empresa: { nome: empresa.nome, razao: empresa.razao, cnpj: verCnpj(empresa.cnpj), emailFatura: empresa.emailFatura, pedido: empresa.pedido, unidades: [...nomes].map(([uid, nome]) => ({ id: uid, nome })) } };
}
export async function faturasCsv(gestor, { id, ...q }) {
  const faturas = await Fatura.findAll({ where: { ...visiveis(gestor), ...(id ? { id } : filtroFaturas(q)) }, order: RECENTES });
  const [itens, nomes] = await Promise.all([itensDe(faturas.map((f) => f.id)), nomesUnidades(gestor.empresaId)]);
  return planilha("Fatura;Situação;Data;Unidade;Função;Pessoas;Horas;Valor", faturas.flatMap((f) => itens.get(f.id).map((i) =>
    [nomeDoMes(f.competencia), f.situacao === "paga" ? "Paga" : "Em aberto", i.date, nomes.get(i.unit), funcao(i.role).nome, i.people, new Valor(i.hours * 100), new Valor(paraCentavos(i.pay))])));
}
/** Uma linha por pessoa que já trabalhou, como `costSheet`. */
export async function gastosCsv(gestor, { mes, unidade }) {
  const linhas = await consulta(`SELECT m.dia, u.nome AS unidade, m.funcao, a.nome, m.inicio_min, m.duracao_min, ${GANHO} AS centavos, ${comTaxaSql(GANHO)} AS total, p.horas_ok_em IS NOT NULL AS ok
    FROM missoes m JOIN participacoes p ON p.missao_id = m.id AND ${FEITA} JOIN unidades u ON u.id = m.unidade_id JOIN autonomos a ON a.conta_id = p.conta_id
    WHERE m.empresa_id = :empresaId AND m.cancelada_em IS NULL ${unidade ? "AND m.unidade_id = :unidade" : ""} ${mes ? "AND to_char(m.dia, 'YYYY-MM') = :mes" : ""} ORDER BY m.inicio_em, a.nome`, { empresaId: gestor.empresaId, unidade, mes });
  return planilha("Data;Unidade;Função;Pessoa;Horário;Pessoa recebe;Taxa do Ponto União;Total;Horas confirmadas", linhas.map((l) => [l.dia, l.unidade, funcao(l.funcao).nome, l.nome, `${horaTexto(l.inicio_min)} às ${horaTexto(l.inicio_min + l.duracao_min)}`, new Valor(l.centavos), new Valor(l.total - l.centavos), new Valor(l.total), l.ok ? "Sim" : "Não"]));
}
