import { z } from "zod";
import { id, senhaAtual, texto } from "../../utils/campos.js";
import { diasEntre } from "../../utils/calendario.js";
import { FILAS_DE_PIX } from "../pagamentos/pix-filas.js";
import { FASES } from "../saldo/recarga-fase.js";
import { NA_SITUACAO, ORDENS } from "../saldo/saldo-filtros.js";
import { partes } from "../../utils/paginar.js";
import { limparCodigoDoPix, quandoFoiOPix } from "../../utils/codigo-do-pix.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";

const motivo = texto(400).min(10, "Explique em pelo menos 10 letras. A pessoa vai ler.");
/** Fica só na auditoria: por que a equipe soltou. */
const porque = texto(400).min(10, "Explique em pelo menos 10 letras por que está liberando.");
const valor = z.number("Digite um valor em reais.").min(0.01, "Digite um valor em reais.").max(1e6);
export const porId = { params: z.object({ id }) };
const dia = z.iso.date("Data inválida.");
/** `fila`: a mesma de /filas, e já diz a situação. */
const filtrosPix = { conta: id.optional(), fila: z.enum(Object.keys(FILAS_DE_PIX)).optional(), situacao: z.enum(["falhou", "enviando", "pago", "todas"]).default("falhou"), tipo: z.enum(["semanal", "antecipado", "todos"]).default("todos"), busca: texto(80).default(""), de: dia.optional(), ate: dia.optional(), alerta: z.enum(["sim", "nao"]).optional(), ordem: z.enum(["padrao", "prazo", "recentes"]).default("padrao") };
export const repasses = { query: z.object({ ...filtrosPix, ...partes() }) };
export const repassesCsv = { query: z.object(filtrosPix) };
const filtrosSaldo = { situacao: z.enum(Object.keys(NA_SITUACAO)).default("todas"), ordem: z.enum(Object.keys(ORDENS)).default("nome"), empresa: id.optional(), busca: texto(80).default("") };
export const saldos = { query: z.object({ ...filtrosSaldo, ...partes(50) }) };
export const saldosCsv = { query: z.object(filtrosSaldo) };
export const saldosBaixos = { query: z.object(partes()) };
const motivoPix = texto(300).min(5, "Diga o que o banco respondeu. A pessoa vai ler.");
export const devolvido = { ...porId, body: z.strictObject({ motivo: motivoPix, valor: z.number("Diga quanto voltou.").min(0, "O valor não pode ser negativo.").max(1e6).optional() }) };
/** O `trocadaEm` do alerta que a equipe conferiu, como veio. */
const conferido = z.iso.datetime("Mande o horário da troca que você conferiu.").transform((v) => new Date(v));
export const feito = { ...porId, body: z.strictObject({ conferido: conferido.optional() }) };
/** Só a equipe lê: fica na auditoria. */
export const assumir = { ...porId, body: z.strictObject({ senha: senhaAtual, motivo: texto(400).min(5, "Conte por que você vai pagar à mão, com pelo menos 5 letras.") }) };
export const feitos = { body: z.strictObject({ ids: z.array(id).min(1, "Escolha pelo menos um Pix.").max(100, "Marque até 100 de cada vez."), conferidos: z.array(z.strictObject({ id, conferido })).max(100).default([]) }) };
/** Sem `fase`, todas. `busca`: a empresa. */
const filtrosRecarga = { fase: z.enum([...FASES, "encerradas"]).optional(), busca: texto(80).default("") };
export const recargas = { query: z.object({ ...filtrosRecarga, ...partes(50) }) };
export const recargasCsv = { query: z.object(filtrosRecarga) };
const centavosCertos = valor.refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use no máximo dois números depois da vírgula.");
/** Sem `recebido`, chegou o valor pedido. */
/** Uma hora de folga: o relógio do banco pode estar adiantado. */
const codigoPix = z.string().max(80).transform(limparCodigoDoPix).refine((v) => { const d = quandoFoiOPix(v); return d && d <= new Date(agora().getTime() + 36e5); }, "Este código não confere. Ele começa com E e tem 32 letras e números.");
export const confirmarRecarga = { ...porId, body: z.strictObject({ recebido: centavosCertos.optional(), codigoPix: codigoPix.optional(), nota: texto(200).default("") }) };
export const confirmarFatura = { ...porId, body: z.strictObject({ nota: texto(200).default("") }) };
export const recusarRecarga = { ...porId, body: z.strictObject({ motivo }) };
/** `motivo` a empresa lê; `nota` é só da equipe. A chave de repetição é obrigatória: aqui um toque a mais é dinheiro a mais. */
const chaveObrigatoria = { headers: z.object({ "idempotency-key": z.string({ error: "Falta a Idempotency-Key." }).min(8, "Chave de repetição curta demais.").max(100) }) };
const nota = texto(200).default("");
export const movimentos = { ...porId, query: z.object({ unidade: id.optional(), tipo: z.enum(["recarga", "missao", "estorno", "devolucao", "ajuste"]).optional(), ...partes() }) };
export const adicionarSaldo = { params: z.object({ unidade: id }), ...chaveObrigatoria, body: z.strictObject({ valor: centavosCertos, motivo, nota }) };
/** Sem `valor`, tira tudo o que ainda resta da entrada. */
export const corrigirSaldo = { ...porId, ...chaveObrigatoria, body: z.strictObject({ valor: centavosCertos.optional(), motivo, nota, mesmoAssim: z.boolean().default(false) }) };
/** Sem datas, o mês de hoje até hoje. */
const periodo = (mais = {}) => z.object({ de: dia.optional(), ate: dia.optional(), ...mais })
  .transform(({ de, ate = diaEm(agora()), ...resto }) => ({ ...resto, ate, de: de ?? `${ate.slice(0, 7)}-01` }))
  .refine(({ de, ate }) => de <= ate, { message: "A data inicial passou da final.", path: ["de"] })
  .refine(({ de, ate }) => diasEntre(de, ate) <= 366, { message: "Escolha até um ano por vez.", path: ["de"] });
export const ganho = { query: periodo({ ...partes(), historico: z.enum(["sim", "nao"]).default("nao") }) };
export const ganhoCsv = { query: periodo() };
const filtrosFatura = { situacao: z.enum(["vencida", "aberta", "emDia", "paga", "todas"]).default("vencida"), empresa: id.optional(), busca: texto(80).default("") };
export const faturas = { query: z.object({ ...filtrosFatura, ...partes() }) };
export const faturasCsv = { query: z.object(filtrosFatura) };
export const notaFiscal = { ...porId, body: z.strictObject({ numero: texto(60).min(1, "Digite o número da nota.") }) };
export const ganhos = { query: z.object({ conta: id, ...partes() }) };
export const retidos = { query: z.object({ situacao: z.enum(["abertos", "analise", "contestado", "liberado", "descontado", "fechados", "todos"]).default("abertos"), busca: texto(80).default(""), ...partes() }) };
export const reter = { ...porId, body: z.strictObject({ motivo }) };
export const descontar = { ...porId, body: z.strictObject({ desconto: valor, motivo }) };
export const contestacoes = { query: z.object({ tipo: z.enum(["ganho", "fatura", "todos"]).default("ganho"), situacao: z.enum(["analise", "aceita", "negada", "retirada", "fechadas", "todas"]).default("analise"), busca: texto(80).default(""), ...partes() }) };
export const decidir = { ...porId, body: z.discriminatedUnion("decisao", [
  z.strictObject({ decisao: z.literal("aceitar"), resposta: motivo, credito: valor }), z.strictObject({ decisao: z.literal("negar"), resposta: motivo }),
]) };
export const bloqueio = { ...porId, body: z.discriminatedUnion("bloquear", [z.strictObject({ bloquear: z.literal(true), motivo }), z.strictObject({ bloquear: z.literal(false), motivo: porque })]) };
export const problemas = { query: z.object(partes()) };
export const problemaResolvido = { params: z.object({ id: z.string().regex(/^\d{1,18}$/, "Não encontramos este aviso.") }) };
