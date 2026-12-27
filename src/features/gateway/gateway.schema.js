import { z } from "zod";
import { id, senhaAtual, texto } from "../../utils/campos.js";
import { digitos, ehCelular, ehCnpj, ehCpf, limparCnpj } from "../../utils/documentos.js";
import { agora } from "../../utils/relogio.js";
import { diaEm } from "../../utils/tempo.js";
import { ehChave, limparChave, tipoDaChave } from "../../utils/pix.js";

const semEspaco = (nome) => z.string(`Cole o ${nome}.`).trim().min(10, `O ${nome} parece incompleto.`).max(300, `O ${nome} é longo demais.`).regex(/^[\x21-\x7e]+$/, `O ${nome} não tem espaço nem acento.`);
/** Como o Pix registra: CNPJ e CPF só com os números, celular com +55. */
export function chaveDaConta(v) {
  const limpa = v.trim(), celular = limpa.replace(/^\+55/, "");
  if (ehCnpj(limpa)) return limparCnpj(limpa);
  if (limpa.startsWith("+") && ehCelular(celular)) return `+55${digitos(celular)}`;
  // O mesmo número pode ser CPF e celular. Sem o +55, vale o CPF; se não for, o teste de conexão recusa.
  if (ehCpf(limpa)) return digitos(limpa);
  const tipo = tipoDaChave(limpa, "");
  return ehChave(tipo, limpa) ? (tipo === "celular" ? "+55" : "") + limparChave(tipo, limpa) : null;
}
const reserva = z.number("Digite o valor da reserva.").min(0, "A reserva não pode ser negativa.").max(1_000_000, "O máximo é R$ 1.000.000.");
const comId = z.object({ id });
/** `parcial`: a tela grava por etapas. O rascunho fica com o que veio, e só vai para o teste completo. */
export const gravar = { body: z.strictObject({
  senha: senhaAtual, base: id.optional(), parcial: z.boolean().optional(), ambiente: z.enum(["teste", "producao"], "Escolha teste ou produção.").optional(), clientId: semEspaco("Client ID").optional(), clientSecret: semEspaco("Client Secret").optional(),
  certificado: z.base64("Envie o arquivo .p12 que a Efí gerou.").min(1).max(27_000, "O certificado é grande demais.").optional(), senhaCertificado: z.string().max(200, "A senha do certificado é longa demais.").optional(),
  chavePix: z.string("Digite a chave Pix.").max(100, "Confira a chave Pix.").transform(chaveDaConta).refine(Boolean, "Confira a chave Pix.").optional(), reserva: reserva.optional(),
  chaveComissao: z.string("Digite a chave Pix da comissão.").max(100, "Confira a chave Pix da comissão.").transform(chaveDaConta).refine(Boolean, "Confira a chave Pix da comissão.").optional(),
}).refine((b) => b.base || b.ambiente, { message: "Escolha teste ou produção.", path: ["ambiente"] }) };
/** `ciente`: o dono leu que um código de R$ 0,01 vai aparecer no histórico da Efí. */
export const testar = { params: comId, body: z.strictObject({ ciente: z.boolean().optional() }).default({}) };
export const ativar = { params: comId, body: z.strictObject({ senha: senhaAtual, outraConta: z.boolean().optional() }) };
export const desligar = { params: comId, body: z.strictObject({ senha: senhaAtual, motivo: texto(400).min(10, "Conte o motivo em pelo menos 10 letras."), mesmoAssim: z.boolean().optional() }) };
export const soSenha = { body: z.strictObject({ senha: senhaAtual }) };
export const cadastrarAvisos = { params: comId, ...soSenha };
export const passar = { body: z.strictObject({ senha: senhaAtual, total: z.number("Confirme o total.").positive("Confirme o total.") }) };
export const parecer = { body: z.strictObject({ senha: senhaAtual, quem: z.enum(["advogado", "contador", "gateway"], "Escolha quem respondeu."), ok: z.boolean("Diga se a resposta foi sim ou não."), dia: z.iso.date("Escolha o dia da resposta.").refine((d) => d <= diaEm(agora()), "O dia não pode ser no futuro."), nota: texto(1000).min(10, "Escreva o que foi respondido.") }) };
export const mudarReserva = { params: comId, body: z.strictObject({ senha: senhaAtual, reserva }) };
