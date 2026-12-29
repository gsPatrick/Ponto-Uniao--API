import { z } from "zod";
import { ESPERA_PIX, ETAPAS_CAMISETA } from "../../config/conteudo/camiseta.js";
import { NOTA_MIN, recusaDe } from "../../config/conteudo/recusas.js";
import { id, texto } from "../../utils/campos.js";
import { partes } from "../../utils/paginar.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { mensagem } from "../suporte/suporte.schema.js";
import { NOMES_ESTADOS } from "./contas-estado.js";
import { ASSUNTOS_DA_DICA } from "./equipe-apoio.constants.js";

const params = z.object({ id });
const motivo = texto(400).min(10, "Explique em pelo menos 10 letras. A pessoa vai ler.");
const resposta = texto(2000).min(1, "Escreva a resposta.");
const ate = z.iso.date("Data inválida.").refine((d) => d >= diaEm(agora()), "O prazo precisa ser de hoje em diante.").optional();
const areas = z.enum(["autonomo", "empresa"]);
const lista = (campos = {}) => ({ query: z.object({ ...campos, ...partes() }) });

export const porId = { params };
export const pagina = lista();
export const pedidos = lista({ grupo: z.enum(["suporte", "lgpd", "seguro", "conta"]).optional(), situacao: z.enum(["esperando", "respondidos", "encerrados", "todos"]).default("esperando"), ordem: z.enum(["espera", "recentes"]).default("espera"), busca: texto(80).default("") });
export const responder = { params, body: mensagem(2000, "Escreva a resposta ou anexe um arquivo.") };
export const mudarPedido = { params, body: z.strictObject({ situacao: z.enum(["atendimento", "encerrado"]) }) };
export const documentos = lista({ situacao: z.enum(["analise", "pedidos", "decididos", "todos"]).default("analise"), conta: id.optional(), empresa: id.optional(), busca: texto(80).default("") });
export const pedirDocumento = { params, body: z.strictObject({ documento: texto(60).min(3, "Diga qual documento."), motivo, ate }) };
const paraQuem = { area: areas, documento: z.string("Escolha o documento.").min(1, "Escolha o documento.").max(40) };
export const previaParaTodos = { body: z.strictObject(paraQuem) };
/** O prazo é obrigatório: sem ele, quem recebe não sabe até quando enviar. */
export const pedirParaTodos = { body: z.strictObject({ ...paraQuem, motivo, ate: ate.unwrap() }) };
/** `arquivo`: o que a equipe abriu. Se a pessoa trocou nesse meio tempo, a resposta não vale para o novo. */
const visto = { arquivo: z.uuid("Arquivo inválido.").optional() };
/** `recusa`: o motivo da lista. `motivo`: o que a equipe acrescenta e a pessoa lê. `nota`: só da equipe. Na suspeita, a nota é obrigatória e não há texto livre para a pessoa. */
const recusaId = z.string("Escolha o motivo da recusa.").refine((v) => recusaDe(v)?.ligado, "Escolha o motivo da recusa."); // a lista muda com a API no ar
const recusar = z.strictObject({ decisao: z.literal("recusar"), recusa: recusaId.optional(), motivo: motivo.optional(), nota: texto(1000).optional(), ate, ...visto }).superRefine((v, ctx) => {
  const erro = (path, message) => ctx.addIssue({ code: "custom", path: [path], message });
  if (!v.recusa && !v.motivo) erro("recusa", "Escolha o motivo da recusa.");
  if (recusaDe(v.recusa)?.grupo !== "fraude") return;
  if ((v.nota ?? "").length < NOTA_MIN) erro("nota", `Conte o que você viu, em pelo menos ${NOTA_MIN} letras. A pessoa não lê.`);
  if (v.motivo) erro("motivo", "Na suspeita, a pessoa lê só o texto padrão. Escreva na nota da equipe.");
});
export const decidirDocumento = { params, body: z.discriminatedUnion("decisao", [z.strictObject({ decisao: z.literal("aprovar"), ...visto }), recusar]) };
export const carteiras = lista({ situacao: z.enum(["analise", "aceita", "recusada", "respondidas", "todas"]).default("analise"), conta: id.optional(), busca: texto(80).default("") });
export const decidirCarteira = { params, body: z.discriminatedUnion("decisao", [z.strictObject({ decisao: z.literal("aceitar"), funcoes: z.array(z.string().max(60)).min(1).max(60).optional(), motivo: texto(400).optional() }), z.strictObject({ decisao: z.literal("recusar"), recusa: recusaId, motivo: texto(400).optional(), nota: texto(1000).optional() })]) };
export const camisetas = lista({ estado: z.enum(["analise", ESPERA_PIX, ...ETAPAS_CAMISETA, "recusada"]).default("pedida"), busca: texto(80).default("") });
export const mudarCamisetas = { body: z.strictObject({ camisetas: z.array(id).min(1, "Escolha pelo menos uma camiseta.").max(100, "Mude até 100 por vez."), estado: z.enum(ETAPAS_CAMISETA.slice(1)) }) };
export const avaliacoes = lista({ situacao: z.enum(["analise", "decididas"]).default("analise"), busca: texto(80).default("") });
export const mudarCamiseta = { params, body: z.discriminatedUnion("estado", [z.strictObject({ estado: z.enum(ETAPAS_CAMISETA) }), z.strictObject({ estado: z.literal("recusada"), motivo })]) };
export const dicas = lista({ situacao: z.enum(["analise", "publicada", "recusada"]).default("analise"), busca: texto(80).default("") });
export const decidirDica = { params, body: z.discriminatedUnion("decisao", [z.strictObject({ decisao: z.literal("publicar"), assunto: z.enum(ASSUNTOS_DA_DICA, "Escolha o assunto da dica.") }), z.strictObject({ decisao: z.literal("recusar"), motivo: motivo.optional() })]) };
export const contas = lista({ area: areas, estado: z.enum(NOMES_ESTADOS).optional(), situacao: z.enum(["ativa", "bloqueada", "desativada", "encerrada"]).optional(), origem: z.enum(["divida", "equipe"]).optional(), busca: texto(80).optional() });
export const marcarCurso = { params, body: z.strictObject({ curso: z.string().max(40), feito: z.boolean() }) };
export const marcarRecebida = { params, body: z.strictObject({ recebeu: z.boolean() }) };
export const verConta = { params: z.object({ area: areas, id }) };
export const mudarConta = { params: z.object({ area: areas, id }), body: z.discriminatedUnion("situacao", [z.strictObject({ situacao: z.literal("desativada"), motivo }), z.strictObject({ situacao: z.literal("ativa"), motivo: motivo.optional() })]) };
export const decidir = { params, body: z.strictObject({ aceita: z.boolean(), resposta }) };
/** `encerrar`: negar e fechar a conversa de uma vez, como a tela diz. Aceitar sempre encerra. */
export const decidirRevisao = { params, body: decidir.body.extend({ encerrar: z.boolean().default(false) }) };
export { abrirAnexo, prepararAnexo } from "../suporte/suporte.schema.js";
