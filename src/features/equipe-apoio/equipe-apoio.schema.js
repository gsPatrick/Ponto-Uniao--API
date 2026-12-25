import { z } from "zod";
import { ETAPAS_CAMISETA } from "../../config/conteudo/camiseta.js";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { ASSUNTOS_DA_DICA, CHAVES, POR_CHAVE } from "./equipe-apoio.constants.js";

const params = z.object({ id });
const motivo = texto(400).min(10, "Explique em pelo menos 10 letras. A pessoa vai ler.");
const resposta = texto(2000).min(1, "Escreva a resposta.");
const ate = z.iso.date("Data inválida.").refine((d) => d >= diaEm(agora()), "O prazo precisa ser de hoje em diante.").optional();
const areas = z.enum(["autonomo", "empresa"]);
const lista = (campos = {}) => ({ query: z.object({ ...campos, ...partes() }) });

export const porId = { params };
export const pagina = lista();
export const pedidos = lista({ grupo: z.enum(["suporte", "lgpd", "seguro", "conta"]).optional(), situacao: z.enum(["esperando", "respondidos", "encerrados", "todos"]).default("esperando") });
export const responder = { params, body: z.strictObject({ texto: resposta }) };
export const mudarPedido = { params, body: z.strictObject({ situacao: z.enum(["atendimento", "encerrado"]) }) };
export const documentos = lista({ situacao: z.enum(["analise", "pedidos"]).default("analise") });
export const pedirDocumento = { params, body: z.strictObject({ documento: texto(60).min(3, "Diga qual documento."), motivo, ate }) };
export const decidirDocumento = { params, body: z.discriminatedUnion("decisao", [z.strictObject({ decisao: z.literal("aprovar") }), z.strictObject({ decisao: z.literal("recusar"), motivo, ate })]) };
export const camisetas = lista({ estado: z.enum([...ETAPAS_CAMISETA, "recusada"]).default("pedida") });
export const mudarCamiseta = { params, body: z.discriminatedUnion("estado", [z.strictObject({ estado: z.enum(ETAPAS_CAMISETA.slice(1)) }), z.strictObject({ estado: z.literal("recusada"), motivo })]) };
export const dicas = lista({ situacao: z.enum(["analise", "publicada", "recusada"]).default("analise") });
export const decidirDica = { params, body: z.discriminatedUnion("decisao", [z.strictObject({ decisao: z.literal("publicar"), assunto: z.enum(ASSUNTOS_DA_DICA, "Escolha o assunto da dica.") }), z.strictObject({ decisao: z.literal("recusar"), motivo: motivo.optional() })]) };
export const contas = lista({ area: areas, situacao: z.enum(["ativa", "bloqueada", "desativada", "encerrada"]).optional(), busca: texto(80).optional() });
export const mudarConta = { params: z.object({ area: areas, id }), body: z.discriminatedUnion("situacao", [z.strictObject({ situacao: z.literal("desativada"), motivo }), z.strictObject({ situacao: z.literal("ativa") })]) };
export const decidir = { params, body: z.strictObject({ aceita: z.boolean(), resposta }) };
export const porChave = { params: z.object({ chave: z.enum(CHAVES, "Este conteúdo não pode ser trocado.") }) };
/** Cada chave tem o seu formato: o aplicativo lê sem conferir de novo. */
export const trocarConteudo = (req) => ({ ...porChave, body: z.strictObject({ valor: Object.hasOwn(POR_CHAVE, req.params.chave) ? POR_CHAVE[req.params.chave] : z.any() }) });
