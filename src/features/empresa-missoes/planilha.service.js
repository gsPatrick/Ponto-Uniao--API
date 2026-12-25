/** Planilha de Encerradas: uma linha por pessoa que trabalhou. As mesmas 20 colunas de sheet.js, no front. */
import { funcao } from "../../config/funcoes.js";
import { centavosDe, minutosTrabalhados } from "../../utils/horas.js";
import { Valor, planilha } from "../../utils/planilha.js";
import { comTaxa, taxaDe } from "../../utils/taxa.js";
import { horaTexto, instante, momentoEm } from "../../utils/tempo.js";
import { cursosPedidos } from "../missoes/requisitos.service.js";
import { horario } from "../participacao/missao-textos.service.js";
import { nomesDosCursos } from "./cursos-pedidos.service.js";
import { CONQUISTAS, NOME_OFERECE } from "./empresa-missoes.constants.js";
import { abrir, idsDaAba } from "./lista-empresa.service.js";

const POR_VEZ = 300;
const hora = (m, quando) => (quando ? horaTexto(Math.round((quando - instante(m.dia, 0, m.fuso)) / 6e4) + 1440) : "");
const simNao = (v) => (v ? "Sim" : "Não");
function requisitos(m, nomeCurso) {
  const conquistas = [...new Set([funcao(m.funcao).conquista, m.exige?.seal].filter(Boolean))];
  return [...(m.exige?.rating ? [`Nota ${m.exige.rating.toLocaleString("pt-BR")} ou mais`] : []), ...cursosPedidos(m).map((id) => `Curso de ${nomeCurso(id).toLowerCase()}`), ...conquistas.map((id) => `Conquista ${CONQUISTAS[id]}`)].join(", ");
}
const minutosDe = (m, p) => (p.situacao === "analise" ? p.acerto.hours * 60 : p.valorCentavos != null ? (p.valorCentavos * 60) / m.valorHoraCentavos : minutosTrabalhados(m, p));
const centavos = (m, p) => p.situacao !== "analise" && p.valorCentavos != null ? p.valorCentavos : centavosDe(minutosDe(m, p), m.valorHoraCentavos);
const COLUNAS = [
  ["Data", (m) => m.dia], ["Unidade", (m) => m.unidade.nome], ["Endereço", (m) => m.endereco], ["Função", (m) => funcao(m.funcao).nome], ["Pessoa", (m, p) => p.autonomo.nome],
  ["Horário combinado", horario], ["Entrada", (m, p) => hora(m, p.entradaEm)], ["Saída", (m, p) => hora(m, p.saidaEm)],
  ["Horas contadas", (m, p) => new Valor((minutosDe(m, p) * 100) / 60)], ["Valor por hora", (m) => new Valor(m.valorHoraCentavos)], ["Adicional", (m) => `${m.adicional}%`], ["Valor", (m, p) => new Valor(centavos(m, p))],
  ["Horas confirmadas", (m, p) => simNao(p.horasOkEm)], ["Liberado pela loja", (m, p) => simNao(p.pelaLoja)],
  ["Requisitos", (m, p, nomeCurso) => requisitos(m, nomeCurso)], ["Benefícios", (m) => m.oferece.map((id) => NOME_OFERECE[id]).join(", ")], ["Publicada por", (m) => m.publicadaPorNome], ["Publicada em", (m) => momentoEm(m.criadoEm, m.fuso).replace("T", " ")],
  ["Taxa do Ponto União", (m, p) => new Valor(taxaDe(centavos(m, p), m.taxaPct))], ["Total", (m, p) => new Valor(comTaxa(centavos(m, p), m.taxaPct))],
];
export async function planilhaDeMissoes(gestor, filtros) {
  const ids = await idsDaAba(gestor, "encerradas", filtros);
  const nomeCurso = await nomesDosCursos();
  const linhas = [];
  for (let i = 0; i < ids.length; i += POR_VEZ) {
    for (const m of await abrir(ids.slice(i, i + POR_VEZ))) {
      if (!m.canceladaEm) for (const p of m.participacoes) if (["finalizada", "analise"].includes(p.situacao)) linhas.push(COLUNAS.map(([, valor]) => valor(m, p, nomeCurso)));
    }
  }
  return planilha(COLUNAS.map(([nome]) => nome).join(";"), linhas);
}
