/** O que vai para o papel e para as planilhas. O desenho continua no front (`billPaper`, `receiptPaper`). */
import { funcao } from "../../config/funcoes.js";
import { regrasDe } from "../../config/regras-versoes.js";
import { Fatura, Unidade } from "../../models/index.js";
import { naoPermitido } from "../../utils/app-error.js";
import { nomeDoMes } from "../../utils/calendario.js";
import { verCnpj } from "../../utils/documentos.js";
import { paraCentavos } from "../../utils/horas.js";
import { planilha, Valor } from "../../utils/planilha.js";
import { horaTexto } from "../../utils/tempo.js";
import { comTaxaSql, FEITA, GANHO } from "../../utils/valor-sql.js";
import { assinatura, nomeDaTaxa, nomeDaTaxaDe, versaoNoDia } from "../conteudo/emissor.service.js";
import { acharFatura, consulta, filtroFaturas, itensDe, RECENTES, telasDe, visiveis } from "./faturas-lista.service.js";

export const nomesUnidades = async (empresaId) => new Map((await Unidade.findAll({ where: { empresaId }, attributes: ["id", "nome"] })).map((u) => [u.id, u.nome]));

/** O nome da função no dia em que a fatura fechou. */
export const nomeNaFatura = (f, id) => regrasDe(f.regraVersao).FUNCOES.find((x) => x.id === id)?.nome ?? funcao(id)?.nome ?? id;
/** `fatura` e `empresa` são os dois argumentos que as funções de papel do front recebem. */
export async function papel(gestor, id, recibo) {
  const f = await acharFatura(gestor, id);
  if (recibo && f.situacao !== "paga") throw naoPermitido("nao-paga", "O comprovante sai depois do pagamento.");
  const { empresa } = gestor;
  // Fatura antiga sai com os nomes do dia em que fechou, mesmo que a empresa ou a unidade tenha mudado.
  const e = f.pagador ?? empresa, versao = recibo ? await versaoNoDia(f.pagaEm, f.conteudoVersao) : f.conteudoVersao;
  const [[fatura], agora, taxa, papelDela] = await Promise.all([telasDe([f]), nomesUnidades(gestor.empresaId), nomeDaTaxaDe(versao), assinatura(recibo ? "comprovante" : "fatura", versao, { mes: nomeDoMes(f.competencia).toLowerCase() })]);
  const nomes = new Map([...agora, ...Object.entries(f.pagador?.unidades ?? {})]);
  fatura.items = fatura.items.map((i) => ({ ...i, roleName: nomeNaFatura(f, i.role) }));
  return { fatura, papel: { ...papelDela, nomeDaTaxa: taxa }, empresa: { nome: e.nome, razao: e.razao, cnpj: verCnpj(e.cnpj ?? ""), emailFatura: empresa.emailFatura, pedido: e.pedido, unidades: [...nomes].map(([uid, nome]) => ({ id: uid, nome })) } };
}
export async function faturasCsv(gestor, { id, ...q }) {
  const faturas = await Fatura.findAll({ where: { ...visiveis(gestor), ...(id ? { id } : filtroFaturas(q)) }, order: RECENTES });
  const [itens, nomes] = await Promise.all([itensDe(faturas.map((f) => f.id)), nomesUnidades(gestor.empresaId)]);
  // A taxa tem uma linha própria, com o nome do dia em que a fatura fechou: assim a soma é o total da fatura.
  const versoes = [...new Set(faturas.map((f) => f.conteudoVersao))], taxas = new Map();
  for (const v of versoes) taxas.set(v, await nomeDaTaxaDe(v));
  return planilha(["Fatura", "Situação", "Data", "Unidade", "Função", "Pessoas", "Horas", "Valor"], faturas.flatMap((f) => {
    const inicio = [nomeDoMes(f.competencia), f.situacao === "paga" ? "Paga" : "Em aberto"];
    return [
      ...itens.get(f.id).map((i) => [...inicio, i.date, f.pagador?.unidades[i.unit] ?? nomes.get(i.unit), nomeNaFatura(f, i.role), i.people, new Valor(i.hours * 100), new Valor(paraCentavos(i.pay))]),
      ...(f.taxaCentavos > 0 ? [[...inicio, "", "", taxas.get(f.conteudoVersao), "", "", new Valor(f.taxaCentavos)]] : []),
    ];
  }));
}
/** Uma linha por pessoa que já trabalhou, como `costSheet`. */
export async function gastosCsv(gestor, { mes, unidade }) {
  const linhas = await consulta(`SELECT m.dia, u.nome AS unidade, m.funcao, a.nome, m.inicio_min, m.duracao_min, ${GANHO} AS centavos, ${comTaxaSql(GANHO)} AS total, p.horas_ok_em IS NOT NULL AS ok
    FROM missoes m JOIN participacoes p ON p.missao_id = m.id AND ${FEITA} JOIN unidades u ON u.id = m.unidade_id JOIN autonomos a ON a.conta_id = p.conta_id
    WHERE m.empresa_id = :empresaId AND m.cancelada_em IS NULL ${unidade ? "AND m.unidade_id = :unidade" : ""} ${mes ? "AND to_char(m.dia, 'YYYY-MM') = :mes" : ""} ORDER BY m.inicio_em, a.nome`, { empresaId: gestor.empresaId, unidade, mes });
  return planilha(["Data", "Unidade", "Função", "Pessoa", "Horário", "Pessoa recebe", await nomeDaTaxa(), "Total", "Horas confirmadas"], linhas.map((l) => [l.dia, l.unidade, funcao(l.funcao).nome, l.nome, `${horaTexto(l.inicio_min)} às ${horaTexto(l.inicio_min + l.duracao_min)}`, new Valor(l.centavos), new Valor(l.total - l.centavos), new Valor(l.total), l.ok ? "Sim" : "Não"]));
}
