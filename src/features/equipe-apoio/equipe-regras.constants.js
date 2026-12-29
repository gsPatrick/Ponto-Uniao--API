/** Até onde a equipe pode mexer em cada regra. O que cada uma faz está em config/regras.js. */
import { z } from "zod";
import { POR_FUNCAO } from "../../config/regras-versoes.js";

const br = (n) => n.toLocaleString("pt-BR");
/** Os limites que a tela mostra são os mesmos que a API confere. `passo` 1 é número inteiro. */
export const LIMITES = {
  TAXA_MISSAO_PCT: { min: 0, max: 50, passo: 0.01 }, REPASSE_DIA_SEMANA: { min: 0, max: 6, passo: 1 }, REPASSE_FERIADO: { opcoes: ["depois", "antes", "manter"] },
  TAXA_ANTECIPACAO_PCT: { min: 0, max: 20, passo: 0.01 }, ANTECIPACAO_DIAS_UTEIS: { min: 0, max: 10, passo: 1 }, ANTECIPACAO_ATE_H: { min: 1, max: 23, passo: 1 },
  RECARGA_MIN: { min: 1, max: 10_000, passo: 1 }, RECARGA_MAX: { min: 100, max: 10_000_000, passo: 1 }, RECARGA_DIAS: { min: 1, max: 30, passo: 1 }, SALDO_BAIXO: { min: 0, max: 1_000_000, passo: 1 },
  FATURA_LIGADA: { opcoes: [false, true] }, FRAUDE_BLOQUEIA_CONTA: { opcoes: [true, false] }, FRAUDE_BLOQUEIA_EMPRESA: { opcoes: [true, false] }, PROCURADOR_PRECISA_PROCURACAO: { opcoes: [true, false] }, VERIFICACAO_ENTRA_TURMA: { opcoes: [true, false] }, FATURA_VENCE_DIA: { min: 1, max: 28, passo: 1 }, FATURA_BLOQUEIA_DIAS: { min: 0, max: 90, passo: 1 },
  // 0 desliga: no limite de seguidas, vale qualquer quantidade; em quem não confirma, só perde o lugar.
  SEGUIDAS_MAX: { min: 0, max: 30, passo: 1, desliga: 0 }, SEGUIDAS_ESCOPO: { opcoes: ["unidade", "empresa"] }, SEGUIDAS_PAUSA_DIAS: { min: 1, max: 30, passo: 1 }, RESERVA_DIAS: { min: 1, max: 90, passo: 1 },
  CONFIRMA_DE_H: { min: 2, max: 72, passo: 1 }, CONFIRMA_ATE_H: { min: 1, max: 48, passo: 1 }, CANCELA_ATE_H: { min: 0, max: 72, passo: 1 },
  SUSPENSAO_DIAS: { lista: true, itens: 6, min: 1, max: 90, passo: 1 }, FALTAS_JANELA_DIAS: { min: 1, max: 365, passo: 1 }, FALTA_DESFAZER_H: { min: 1, max: 168, passo: 1 }, SUSPENSAO_SEM_CONFIRMAR_H: { min: 0, max: 720, passo: 1, desliga: 0 },
  ENTRADA_ANTES_MIN: { min: 0, max: 180, passo: 1 }, SAIDA_ATE_MIN: { min: 5, max: 180, passo: 1 }, TOLERANCIA_MIN: { min: 0, max: 60, passo: 1 }, EXTRA_MAX_H: { min: 0.5, max: 6, passo: 0.5 },
  HORAS_MIN: { min: 0.5, max: 24, passo: 0.5 }, HORAS_MAX: { min: 1, max: 24, passo: 0.5 }, VAGAS_MAX: { min: 1, max: 200, passo: 1 }, MESES_A_FRENTE: { min: 1, max: 12, passo: 1 },
  // Em R$, antes do adicional. 0 é sem piso ou sem teto.
  VALOR_HORA_TIPO: { opcoes: ["fixo", "minimo", "sugerido"] }, VALOR_HORA_PISO: { min: 0, max: 1000, passo: 0.01, desliga: 0 }, VALOR_HORA_TETO: { min: 0, max: 1000, passo: 0.01, desliga: 0 },
  ADICIONAIS: { lista: true, crescente: true, itens: 12, min: 0, max: 200, passo: 1, mantem: [0] }, NOTAS_MINIMAS: { lista: true, crescente: true, itens: 6, min: 0, max: 5, passo: 0.1, mantem: [0] },
  PRIMEIRA_PONTUACAO: { min: 0, max: 100, passo: 1 }, PERTO_KM: { min: 1, max: 200, passo: 1 }, CARTEIRA_ANALISE_DIAS: { min: 1, max: 30, passo: 1 }, TURMA_LUGARES: { min: 1, max: 500, passo: 1 }, TURMA_CANCELA_ATE_H: { min: 0, max: 168, passo: 1 }, CONVITE_DIAS: { min: 1, max: 30, passo: 1 }, CHAVE_PIX_RECENTE_DIAS: { min: 0, max: 90, passo: 1 },
  // Teste com mais de 7 dias já não diz nada, e a Efí reenvia avisos por até 30 dias: estes dois limites são segurança.
  MODO_FINANCEIRO: { opcoes: ["manual", "automatico"] }, COBRANCA_TAXA: { opcoes: ["adicional_empresa", "desconto_trabalhador"] }, GATEWAY_TESTE_VALE_H: { min: 1, max: 168, passo: 1 }, GATEWAY_ANTIGA_DIAS: { min: 30, max: 90, passo: 1 }, GATEWAY_AVISA_DIAS: { lista: true, crescente: true, itens: 6, min: 1, max: 90, passo: 1 },
  TARIFA_GATEWAY: { opcoes: ["ponto_uniao", "empresa"] }, SAIDA_TENTA_MIN: { min: 15, max: 1440, passo: 1 },
  // Menos de 6 meses de registro de acesso é contra a lei (Marco Civil da Internet, artigo 15): o piso não sai daqui.
  FATURA_PIX_H: { min: 1, max: 168, passo: 1 }, BOLETO_DIAS: { min: 1, max: 30, passo: 1 }, PAGAMENTO_INFORMADO_DIAS: { min: 1, max: 30, passo: 1 },
  FATURA_AVISA_DIAS: { min: 0, max: 15, passo: 1 }, FATURA_LIBERADA_DIAS: { min: 1, max: 60, passo: 1 },
  RECARGAS_PRONTAS: { lista: true, crescente: true, itens: 6, min: 1, max: 10000000, passo: 1 }, RECARGA_NA_TELA_DIAS: { min: 1, max: 365, passo: 1 }, RECARGA_COMPROVANTE: { opcoes: [true, false] }, NOTA_NO_INICIO_DIAS: { min: 0, max: 60, passo: 1 },
  LIMITE_AVISO_PCT: { min: 1, max: 100, passo: 1 }, MADRUGADA_DE_H: { min: 12, max: 23, passo: 1 }, MADRUGADA_ATE_H: { min: 0, max: 11, passo: 1 },
  ADICIONAL_NOITE_PCT: { min: 0, max: 200, passo: 1 }, ADICIONAL_DOMINGO_PCT: { min: 0, max: 200, passo: 1 }, ADICIONAL_FACULTATIVO_PCT: { min: 0, max: 200, passo: 1 },
  ADICIONAL_FERIADO_PCT: { min: 0, max: 200, passo: 1 }, VAGA_VAZIA_H: { min: 1, max: 168, passo: 1 },
  ATRASOS: { lista: true, crescente: true, itens: 6, min: 5, max: 240, passo: 1 }, PESO_NOTA: { min: 0, max: 100, passo: 1 }, PESO_PRESENCA: { min: 0, max: 100, passo: 1 },
  PESO_EXPERIENCIA: { min: 0, max: 100, passo: 1 }, EXPERIENCIA_MISSOES: { min: 1, max: 1000, passo: 1 }, PONTUACAO_VALE: { opcoes: ["todos", "novas"] },
  SELO_CONFIANCA_NOTA: { min: 0, max: 5, passo: 0.1 }, SELO_CONFIANCA_MISSOES: { min: 1, max: 500, passo: 1 }, SELO_PONTUAL_PCT: { min: 1, max: 100, passo: 1 },
  SELO_PONTUAL_MISSOES: { min: 1, max: 500, passo: 1 }, META_MISSOES: { lista: true, crescente: true, exatos: true, itens: 5, min: 1, max: 10000, passo: 1 },
  META_FUNCOES: { min: 1, max: 60, passo: 1 }, META_PIX: { min: 1, max: 1000, passo: 1 }, META_NOTA: { min: 1, max: 5, passo: 0.1 },
  META_CINCO: { lista: true, crescente: true, exatos: true, itens: 2, min: 1, max: 10000, passo: 1 },
  META_CURSOS: { lista: true, crescente: true, exatos: true, itens: 2, min: 1, max: 60, passo: 1 }, SEGURO_ANTES_H: { min: 0, max: 24, passo: 1 },
  SEGURO_DEPOIS_H: { min: 0, max: 24, passo: 1 }, SESSAO_EQUIPE_H: { min: 1, max: 72, passo: 1 }, GUARDA_ACESSO_MESES: { min: 6, max: 120, passo: 1 }, USO_GUARDA_MESES: { min: 1, max: 60, passo: 1 }, RASCUNHO_DIAS: { min: 30, max: 365, passo: 1 }, GUARDA_DOCUMENTOS_MESES: { min: 0, max: 120, passo: 1, desliga: 0 }, GUARDA_CONTRATO_MESES: { min: 0, max: 240, passo: 1, desliga: 0 },
  CAMISETA_VALOR: { min: 0, max: 1000, passo: 0.01, desliga: 0 }, CAMISETA_ENTREGA: { min: 0, max: 1000, passo: 0.01, desliga: 0 }, CAMISETA_PRAZO_DE: { min: 1, max: 90, passo: 1 }, CAMISETA_PRAZO_ATE: { min: 1, max: 90, passo: 1 },
  LOCALIZACAO_LIGADA: { opcoes: [true, false] }, LOCALIZACAO_OBRIGATORIA: { opcoes: [true, false] }, LOCALIZACAO_CADA_MIN: { min: 1, max: 60, passo: 1 }, LOCALIZACAO_GUARDA_DIAS: { min: 1, max: 365, passo: 1 },
  ARQUIVO_MB: { min: 2, max: 25, passo: 1 }, ANEXO_MB: { min: 1, max: 25, passo: 1 }, ANEXOS_POR_MENSAGEM: { min: 1, max: 10, passo: 1 }, CURSO_VIDEO_MB: { min: 20, max: 1000, passo: 10 }, CURSO_VIDEO_INTEIRO: { opcoes: [true, false] }, AVISO_VALE_H: { min: 1, max: 168, passo: 1 }, CAMISETA_LEMBRA_H: { min: 2, max: 168, passo: 1 },
  TROCA_EMPRESA_PEDE_ACEITE: { opcoes: [true, false] }, VIDA_LIGADA: { opcoes: [true, false] }, COMUNIDADE_LIGADA: { opcoes: [true, false] },
  CAMISETA_LIGADA: { opcoes: [true, false] }, CAMISETA_OBRIGATORIA: { opcoes: [true, false] }, CAMISETA_NA_RESERVA: { opcoes: [true, false] }, SUSPENSAO_SEM_ANTECIPAR: { opcoes: [true, false] }, SEGURO_LIGADO: { opcoes: [true, false] }, CURSOS_LIGADOS: { opcoes: [true, false] }, TURMAS_LIGADAS: { opcoes: [true, false] },
  ANTECIPACAO_LIGADA: { opcoes: [true, false] },
  // Prazos da equipe, em horas corridas, até 60 dias.
  ...Object.fromEntries(["CADASTROS", "REVISOES", "DOCUMENTOS", "ALERTAS", "VINCULOS", "TURMAS", "HORAS", "NEGADAS", "SUSPENSOES", "CONTESTACOES", "AVALIACOES", "RETIDOS", "SUPORTE", "SEGURO", "CONTAS", "RECARGAS", "PIX_FALHOU", "ENCERRAMENTOS", "COMUNIDADE", "CAMISETAS", "DICAS"].map((f) => [`PRAZO_${f}_H`, { min: 0, max: 1440, passo: 1, desliga: 0 }])),
};
const MANTEM = { ADICIONAIS: "Mantenha o 0, que é sem adicional.", NOTAS_MINIMAS: "Mantenha o 0, que é sem nota mínima." };
/** 1,85 é múltiplo de 0,01, mas a conta com vírgula erra por um fio. Nas taxas, compara o número escrito com duas casas: com três, o código e o banco arredondariam diferente. */
const noPasso = (passo) => (v) => (passo === 0.01 ? Number(v.toFixed(2)) === v : Math.abs(v / passo - Math.round(v / passo)) < 1e-6);
const textoDoPasso = (passo) => (passo === 1 ? "Use um número inteiro." : passo === 0.01 ? "Use até duas casas depois da vírgula." : `Use de ${br(passo)} em ${br(passo)}.`);
const numero = ({ min, max, passo }) => z.number("Digite um número.").min(min, `O mínimo é ${br(min)}.`).max(max, `O máximo é ${br(max)}.`).refine(noPasso(passo), textoDoPasso(passo));
const exatos = (l) => `Use ${l.itens} valores.`;
function esquema(regra, l) {
  if (l.opcoes) return z.union(l.opcoes.map((o) => z.literal(o)), "Escolha uma das opções.");
  if (!l.lista) return numero(l);
  let lista = z.array(numero(l), "Preencha a lista.").min(1, "Deixe pelo menos um valor.").max(l.itens, l.exatos ? exatos(l) : `Use até ${l.itens} valores.`);
  if (l.exatos) lista = lista.length(l.itens, exatos(l));
  if (l.crescente) lista = lista.refine((v) => v.every((n, i) => !i || n > v[i - 1]), "Coloque do menor para o maior, sem repetir.");
  return l.mantem ? lista.refine((v) => l.mantem.every((n) => v.includes(n)), MANTEM[regra]) : lista;
}
const campos = Object.fromEntries(Object.entries(LIMITES).map(([regra, l]) => [regra, esquema(regra, l)]));
/** Só as regras que mudam. O que falta continua como está. */
export const REGRAS = z.strictObject(campos).partial();
/** Exceção de uma função. Regra ausente segue a geral. */
export const LIMITES_DA_FUNCAO = Object.fromEntries(POR_FUNCAO.map((regra) => [regra, LIMITES[regra]]));
export const REGRAS_DA_FUNCAO = z.strictObject(Object.fromEntries(POR_FUNCAO.map((regra) => [regra, esquema(regra, LIMITES_DA_FUNCAO[regra])]))).partial();

const JORNADA_LONGA_H = 8, DA_PONTUACAO = ["PESO_NOTA", "PESO_PRESENCA", "PESO_EXPERIENCIA", "EXPERIENCIA_MISSOES"];
/** O que a equipe precisa saber antes de salvar. Não impede. */
export function avisosDasRegras(antes, depois) {
  const maximos = (r) => [["", r.HORAS_MAX], ...r.FUNCOES.map((f) => [f.id, f.regras?.HORAS_MAX])];
  const eram = new Map(maximos(antes));
  const longa = maximos(depois).some(([de, h]) => h > JORNADA_LONGA_H && h !== eram.get(de));
  const pesos = DA_PONTUACAO.some((r) => antes[r] !== depois[r]), saiPara = antes.PONTUACAO_VALE !== depois.PONTUACAO_VALE;
  return [
    ...(longa ? ["Confirme com o advogado antes de usar jornadas longas."] : []),
    ...((pesos && depois.PONTUACAO_VALE === "todos") || saiPara ? ["A pontuação de quem já trabalha pode mudar na hora."] : []),
    ...(["GUARDA_ACESSO_MESES", "GUARDA_DOCUMENTOS_MESES", "GUARDA_CONTRATO_MESES"].some((r) => antes[r] !== depois[r]) ? ["Autônomos e empresas vão precisar aceitar os termos de novo."] : []),
  ];
}

/** O valor da hora da tabela contra o piso e o teto. 0 é sem piso ou sem teto. */
function erroNoValor({ centavos }, { VALOR_HORA_TIPO: tipo, VALOR_HORA_PISO: piso = 0, VALOR_HORA_TETO: teto = 0 }) {
  if (piso && teto && piso > teto) return { campo: "VALOR_HORA_PISO", texto: "O piso do valor da hora passou do teto." };
  if (["minimo", "sugerido"].includes(tipo) && teto && centavos > teto * 100) return { campo: "VALOR_HORA_TETO", texto: "O valor da tabela passou do teto." };
  if (tipo === "sugerido" && piso && centavos < piso * 100) return { campo: "VALOR_HORA_PISO", texto: "O valor da tabela está abaixo do piso." };
  return null;
}
/** O que só dá para conferir olhando as regras todas juntas. Devolve { campo, texto } ou null. */
export function erroEntreRegras(r) {
  if (r.CONFIRMA_ATE_H >= r.CONFIRMA_DE_H) return { campo: "CONFIRMA_ATE_H", texto: "A confirmação precisa abrir antes de fechar." };
  if (r.HORAS_MIN > r.HORAS_MAX) return { campo: "HORAS_MIN", texto: "O mínimo de horas passou do máximo." };
  if (r.RECARGA_MIN > r.RECARGA_MAX) return { campo: "RECARGA_MIN", texto: "A recarga mínima passou da máxima." };
  if (r.CAMISETA_PRAZO_DE > r.CAMISETA_PRAZO_ATE) return { campo: "CAMISETA_PRAZO_DE", texto: "O prazo mínimo da camiseta passou do máximo." };
  if (r.PESO_NOTA + r.PESO_PRESENCA + r.PESO_EXPERIENCIA !== 100) return { campo: "PESO_NOTA", texto: "Os três pesos da pontuação precisam somar 100." };
  // Trocar a geral pode brigar com a exceção de uma função.
  for (const f of r.FUNCOES ?? []) {
    const dela = { ...r, ...f.regras, FUNCOES: [] }, erro = (f.regras && erroEntreRegras(dela)) || (f.ativa !== false && erroNoValor(f, dela));
    if (erro) return { ...erro, campo: `FUNCOES.${f.id}.${erro.campo}`, texto: `${f.nome}: ${erro.texto}` };
  }
  return null;
}
