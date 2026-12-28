/** Dados inventados, só para ver e testar os PDFs: sem dados, normal e extremo. */
import termos from "../src/config/regras-texto/textos/termos.js";
import { preencher } from "../src/config/regras-texto/frases.js";
import { frasesDe } from "../src/config/conteudo/regras-em-texto.js";
import { REGRAS_PADRAO } from "../src/config/regras.js";
import { EMPRESA } from "../src/config/conteudo/contatos.js";
import { PAPEIS } from "../src/config/conteudo/papeis.js";

const LONGO = "Supermercados Reunidos Irmãos Albuquerque de Vasconcellos Comércio de Alimentos e Bebidas Ltda.";
const emissor = { razao: "Ponto União Exemplo Ltda.", cnpj: "00.000.000/0001-00", endereco: "Rua de Exemplo, 100, Centro, Novo Hamburgo, RS" };
const papel = (qual, titulo = PAPEIS[qual].titulo) => ({ titulo, observacao: "", rodape: EMPRESA.papel, contato: "Fale com a gente pelo suporte, no aplicativo.", emissor, ...(["fatura", "comprovante", "gastos"].includes(qual) && { nomeDaTaxa: "Taxa do Ponto União" }) });
const vazio = (qual, titulo) => ({ ...papel(qual, titulo), rodape: "", contato: "", emissor: { razao: "", cnpj: "", endereco: "" } });
const cheio = (qual) => ({ ...papel(qual, "Documento com um título muito comprido, no limite do painel"), observacao: "Observação escrita no painel, no tamanho máximo. ".repeat(6), rodape: "Rodapé comprido escrito no painel. ".repeat(6), contato: "Fale com a gente pelo telefone (51) 90000-0000, pelo e-mail atendimento@exemplo.com.br ou pelo suporte, no aplicativo.", emissor: { razao: LONGO, cnpj: emissor.cnpj, endereco: "Avenida Presidente Juscelino Kubitschek de Oliveira, 12345, Bloco C, Sala 1204, Bairro Nossa Senhora das Graças, Novo Hamburgo, RS" } });
const fila = (n, fazer) => Array.from({ length: n }, (_, i) => fazer(i)), dia = (i, mes = "11") => `2026-${mes}-${String((i % 28) + 1).padStart(2, "0")}`;
const FUNCOES = ["Operador de caixa", "Reposição", "Padaria", "Hortifrúti"], LOJAS = ["Mercado Modelo", "Empório da Vila", "Atacado Sul"];
const empresa = { nome: "Mercado Modelo", razao: "Mercado Modelo Ltda.", cnpj: "11.222.333/0001-81", pedido: "PO-4821", unidades: [{ id: "c", nome: "Centro" }, { id: "v", nome: "Vila Nova" }] };
const soma = (l, k) => Math.round(l.reduce((t, x) => t + x[k], 0) * 100) / 100;
const FEITO = "2026-12-28";

const itens = fila(9, (i) => ({ date: dia(i * 3), roleName: FUNCOES[i % 4], unit: i % 3 ? "c" : "v", people: (i % 3) + 1, hours: ((i % 3) + 1) * 6, pay: ((i % 3) + 1) * 108 }));
const conta = (mais) => { const missoes = soma(itens, "pay"), taxa = Math.round(missoes * 10) / 100; return { id: "3f6c1b52-7f0e-4f1c-9a55-0c2f1b7f9e10", name: "Novembro de 2026", key: "2026-11", fechadaEm: "2026-12-01", vencimento: "2026-12-05", items: itens, taxa, total: missoes + taxa, ...mais }; };
const paga = { state: "paga", paidOn: "2026-12-03", method: "Pix" };
const pixDe = (i, mais) => ({ id: `p${i}`, date: dia(i * 7, "12"), paidOn: dia(i * 7, "12"), total: 324, fee: 0, n: 3, chave: "ma•••@exemplo.com", idBanco: `pedido-${i}`, items: fila(3, (k) => ({ date: dia(k + i, "12"), roleName: FUNCOES[k], place: LOJAS[k], hours: 6, pay: 108 })), ...mais });
const mes = (name, m, n) => { const pix = fila(n, (i) => pixDe(i, { date: dia(i * 7, m), paidOn: dia(i * 7, m) })); return { name, total: soma(pix, "total"), pix }; };
const meses = [mes("Dezembro de 2026", "12", 3), mes("Novembro de 2026", "11", 4)];
const gente = fila(8, (i) => ({ dia: dia(i * 3, "12"), nome: ["Marina Duarte", "João Prado", "Lia Campos", "Rui Tavares"][i % 4], funcao: FUNCOES[i % 4], horas: 6, valor: 108, unidadeId: i % 3 ? "c" : "v", ok: i !== 7 }));
const gasto = (linhas) => ({ empresa, mes: "Dezembro de 2026", emitido: FEITO, linhas, unidades: empresa.unidades.map((u) => ({ ...u, valor: soma(linhas.filter((l) => l.unidadeId === u.id), "valor") })).filter((u) => u.valor), soma: { pay: soma(linhas, "valor"), fee: Math.round(soma(linhas, "valor") * 10) / 100, total: Math.round(soma(linhas, "valor") * 110) / 100 } });
const aceite = { conta: "Marina Duarte", texto: preencher(termos, frasesDe(REGRAS_PADRAO, undefined, { empresa: emissor })), versao: "1.0", em: "2026-12-10", exato: true };
const linha = (i, mais) => ({ data: `${String((i % 28) + 1).padStart(2, "0")}/12`, texto: ["Marina Duarte", "João Prado", "Lia Campos"][i % 3], apoio: `${FUNCOES[i % 4]}, Centro, 6 horas`, valor: "R$ 118,80", ...mais });
const relatorio = (linhas, mais) => ({ quem: ["Empresa", "Mercado Modelo Ltda."], emitido: FEITO, filtros: [], somas: [["Total", "R$ 1.663,20"], ["Pessoas", "R$ 1.512,00"], ["Horas", "84 horas"]].map(([nome, valor]) => ({ nome, valor })), blocos: [{ titulo: "Dezembro de 2026", linhas }], cortado: "", papel: papel("gastos", "Gastos com missões"), ...mais });
const e = (modelo, caso, dados) => ({ modelo, caso, dados });

export const EXEMPLOS_PDF = [
  e("fatura", "normal", { fatura: conta({ state: "aberta" }), empresa, papel: papel("fatura", "Fatura de novembro de 2026") }),
  e("fatura", "vencida", { fatura: conta({ state: "vencida", unidade: "c", notaFiscal: "000.123" }), empresa, papel: papel("fatura", "Fatura de novembro de 2026") }),
  e("fatura", "sem-dados", { fatura: conta({ state: "aberta", items: [], taxa: 0, total: 0 }), empresa: { nome: "Loja", unidades: [] }, papel: vazio("fatura", "Fatura de novembro de 2026") }),
  e("fatura", "extremo", { fatura: conta({ state: "vencida", items: fila(320, (i) => ({ date: dia(i), roleName: "Operador de carga e expedição com nome bem comprido", unit: "x", people: 999, hours: 99999.5, pay: 99999999.99, ...(i === 3 && { text: "Crédito de contestação aceita, com um texto comprido para ver a quebra de linha", pay: -1234.5 }) })), total: 99999999.99, taxa: 9999999.99 }), empresa: { nome: LONGO, razao: LONGO, cnpj: empresa.cnpj, pedido: "PEDIDO-".repeat(8), unidades: [{ id: "x", nome: `Unidade ${LONGO}` }] }, papel: cheio("fatura") }),
  e("comprovante", "normal", { fatura: conta(paga), empresa, papel: papel("comprovante") }),
  e("comprovante", "extremo", { fatura: conta({ ...paga, total: 99999999.99 }), empresa: { ...empresa, razao: LONGO }, papel: cheio("comprovante") }),
  e("pix", "normal", { nome: "Marina Duarte", pix: pixDe(1), papel: papel("pix") }),
  e("pix", "antecipado", { nome: "Marina Duarte", pix: pixDe(2, { early: true, fee: 6.48, total: 317.52, fimAFim: "E00000000202612281432AbCdEfGhIjK" }), papel: papel("pix") }),
  e("pix", "extremo", { nome: `${LONGO} 😀`, pix: pixDe(1, { total: 99999999.99, items: fila(90, (i) => ({ date: dia(i), roleName: "Função de nome comprido para quebrar a linha do papel", place: LONGO, hours: 12.5, pay: 99999999.99, note: "Voltou de um Pix devolvido" })) }), papel: cheio("pix") }),
  e("extrato", "normal", { nome: "Marina Duarte", emitido: FEITO, meses, aCaminho: [pixDe(3, { paidOn: undefined })], total: soma(meses, "total"), papel: papel("extrato") }),
  e("extrato", "sem-dados", { nome: "Marina", emitido: FEITO, meses: [], aCaminho: [], total: 0, papel: vazio("extrato") }),
  e("extrato", "extremo", { nome: LONGO, emitido: FEITO, meses: fila(24, (i) => mes(`Mês ${i + 1} de 2026`, "10", 8)), aCaminho: fila(6, (i) => pixDe(i, { total: 99999999.99 })), total: 99999999.99, papel: cheio("extrato") }),
  e("informe", "normal", { nome: "Marina Duarte", cpf: "000.000.000-00", ano: 2026, emitido: FEITO, meses: ["Outubro", "Novembro", "Dezembro"].map((m, i) => ({ name: `${m} de 2026`, n: i + 2, valor: 648 * (i + 1) })), total: 3888, papel: papel("informe", "Informe de 2026") }),
  e("informe", "sem-dados", { nome: "Marina", cpf: "", ano: 2026, emitido: FEITO, meses: [], total: 0, papel: vazio("informe", "Informe de 2026") }),
  e("gastos", "normal", { ...gasto(gente), papel: papel("gastos") }),
  e("gastos", "sem-dados", { ...gasto([]), papel: vazio("gastos") }),
  e("gastos", "extremo", { ...gasto(fila(300, (i) => ({ ...gente[i % 8], nome: LONGO, valor: 99999.99 }))), empresa: { ...empresa, razao: LONGO }, papel: cheio("gastos") }),
  e("relatorio", "normal", relatorio(fila(14, (i) => linha(i)), { filtros: [["Período", "01/11/2026 a 31/12/2026"], ["Unidade", "Centro"]] })),
  e("relatorio", "sem-dados", { ...relatorio([]), quem: null, filtros: [["Período", "Desde o começo"]], somas: [{ nome: "Total", valor: "R$ 0,00" }], blocos: [], papel: vazio("gastos", "Presença e faltas") }),
  e("relatorio", "extremo", relatorio(fila(400, (i) => linha(i, { texto: LONGO, apoio: `${LONGO} Horas a conferir`, valor: "R$ 99.999.999,99" })), { quem: ["Empresa", LONGO], filtros: [["Período", "Desde o começo"], ["Busca", LONGO]], cortado: "Este arquivo mostra as primeiras 5.000 linhas de 12.345. Os totais são de todas.", papel: cheio("gastos") })),
  e("aceite", "normal", { ...aceite, papel: papel("aceite") }),
  e("aceite", "extremo", { ...aceite, conta: LONGO, quem: "Sônia Prates", exato: false, papel: cheio("aceite") }),
];
