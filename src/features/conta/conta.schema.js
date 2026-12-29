import { z } from "zod";
import { code, email, id, senhaAtual, texto } from "../../utils/campos.js";
import { ehCelular } from "../../utils/documentos.js";

const sim = z.boolean();
const hora = z.string().regex(/^([01]?\d|2[0-3])$/, "Hora inválida.");
/** Uma lista por área: campo desconhecido é recusado, nunca guardado. */
const comuns = {
  novoAcesso: sim, novidades: sim, canalApp: sim, canalCelular: sim, canalEmail: sim, canalWhats: sim,
  silencio: sim, silencioDe: hora, silencioAte: hora, melhorar: sim, economia: sim,
  tema: z.enum(["encontro", "tarde", "auto"]), menu: z.enum(["aberto", "recolhido", "escondido"]), barra: z.enum(["fixo", "icones", "some"]),
  texto: z.enum(["normal", "grande", "maior"]), contraste: z.enum(["normal", "alto"]), movimento: z.enum(["normal", "menos"]),
  negrito: z.enum(["normal", "sim"]), leitura: z.enum(["normal", "folga"]), foco: z.enum(["normal", "forte"]), semana: z.enum(["domingo", "segunda"]),
};
/** O primeiro acesso: "dados" pergunta e mostra a tela, "telas" só mostra, vazio é conta de antes do guia. */
const guia = z.enum(["", "dados", "telas", "feito"]);
const doAutonomo = {
  guia,
  distancia: z.enum(["1", "2", "5", "10", "20", "30", "60", "todas"]), minimo: z.enum(["0", "70", "100", "150"]), liberadas: sim,
  funcoes: z.array(z.string().max(60)).max(60), dias: z.array(z.enum(["0", "1", "2", "3", "4", "5", "6"])).max(7), periodos: z.array(z.enum(["manha", "tarde", "noite"])).max(3),
  meta: z.number().min(0).max(100000), reserva: z.string().regex(/^\d{1,2}$/), ocultar: sim, comprovante: sim,
  localizacao: z.enum(["uso", "nunca"]), fotoLojas: sim, perto: sim, lembrete: sim, pagamentos: sim, comunidade: sim, antes: z.enum(["1", "3", "12"]),
};
const daEmpresa = { guia, vagas: sim, chegadas: sim, horas: sim, faturas: sim };
/** `conferidos`: os Primeiros passos do painel que a pessoa já olhou. `nome`: aparece no menu e no Registro. Os quatro avisos são os grupos do sino do painel. */
const daEquipe = { guia, conferidos: z.array(z.string().max(40)).max(40), nome: texto(60).min(1, "Escreva o seu nome."), ocultar: sim, dinheiro: sim, cadastros: sim, atendimento: sim, operacao: sim };
/** Valem só neste aparelho: ficam na sessão. */
export const DO_APARELHO = ["vibrar", "numero", "pushDepois"];
const aparelho = { vibrar: sim, numero: sim, pushDepois: z.number().int().min(0) };
const PREFERENCIAS = {
  autonomo: z.strictObject({ ...comuns, ...doAutonomo, ...aparelho }).partial(),
  gestor: z.strictObject({ ...comuns, ...daEmpresa, ...aparelho }).partial(),
  equipe: z.strictObject({ ...comuns, ...daEquipe, ...aparelho }).partial(),
};
export const preferencias = (req) => ({ body: PREFERENCIAS[req.conta.tipo] });
export const porSessaoId = { params: z.object({ id }) };
export const comSenha = { body: z.strictObject({ senha: senhaAtual }) };
export const contato = { body: z.union([
  z.strictObject({ email, senha: senhaAtual }),
  z.strictObject({ telefone: z.string().max(20).refine(ehCelular, "Digite o DDD e o número."), senha: senhaAtual }),
], "Confira os dados e tente de novo.") };
export const confirmarContato = { body: z.strictObject({ code }) };
