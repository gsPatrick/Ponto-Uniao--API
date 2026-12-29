/** O formato de cada conteúdo que a equipe pode trocar. Chave fora daqui não existe. O que vale para todo texto (sem HTML, sem a taxa escrita à mão, só {chaves} que existem) está em conteudo/conteudos-conferir.service.js. */
import { z } from "zod";
import { AVISOS, CANAIS_AVISO, desligaveis, PORQUE_FIXO, TAMANHO_AVISO } from "../../config/conteudo/avisos.js";
import { CAMISETA } from "../../config/conteudo/camiseta.js";
import { REDES } from "../../config/conteudo/campos.js";
import { EXIGENCIA, SEMPRE_EXIGIDOS } from "../../config/conteudo/documentos.js";
import { estaLigado, FAIXA_DO_LIMITE, FIXOS } from "../../config/conteudo/listas.js";
import { EMAILS } from "../../config/conteudo/emails.js";
import TRAININGS from "../../config/conteudo/cursos.js";
import { PAPEIS } from "../../config/conteudo/papeis.js";
import { SUBJECTS } from "../../config/conteudo/dicas.js";
import { FUNCOES, FUNCOES_PADRAO } from "../../config/funcoes.js";
import { VERSAO_LEGAL } from "../../config/regras.js";
import { email, texto } from "../../utils/campos.js";
import { digitos, ehCnpj, ehTelefone, limparCnpj } from "../../utils/documentos.js";
import { FORMATO_DA_COMUNIDADE } from "./formato-da-comunidade.js";
import { REGRAS, REGRAS_DA_FUNCAO } from "./equipe-regras.constants.js";

export const ASSUNTOS_DA_DICA = SUBJECTS.map(([id]) => id).filter((id) => id !== "todas");
/** De 1 a `max` itens, dizendo o limite: a frase pronta do Zod é em inglês. */
const varios = (item, max, vazio = "Deixe pelo menos um item.") => z.array(item).min(1, vazio).max(max, `Use até ${max} itens.`);
const frase = (max) => texto(max).min(1, "Preencha todos os textos.");
const chave = z.string().regex(/^[a-z0-9-]{1,40}$/, "Use só letras minúsculas, números e traço no id.");
const semRepetir = (campos, max) => z.array(z.strictObject({ id: chave, ...campos })).min(1, "Deixe pelo menos um item.").max(max, `Use até ${max} itens.`).refine((l) => new Set(l.map((x) => x.id)).size === l.length, "Há dois itens com o mesmo id.");
/** `guardados`: o que está desligado. Fica com a equipe, para ligar de novo sem escrever tudo outra vez. */
const guardados = (item, max) => z.array(item).max(max, `Use até ${max} itens.`).default([]);
/** Uma aula: texto para ler (com foto, se quiser), vídeo ou PDF. `file` é o código do arquivo já enviado. */
const aulas = z.array(z.strictObject({ id: chave, type: z.enum(["leitura", "video", "arquivo"], "Escolha o tipo da aula."), title: frase(80), text: texto(8000).optional(), file: z.uuid("O arquivo não chegou inteiro. Envie de novo.").optional(), name: texto(120).optional(), seconds: z.number().int().min(1).max(86_400).optional() })
  .refine((a) => (a.type === "leitura" ? !!a.text : !!a.file), { error: "Falta o texto, o vídeo ou o PDF de uma aula.", path: ["file"] })).max(30, "Use até 30 aulas em cada curso.").refine((l) => new Set(l.map((x) => x.id)).size === l.length, "Há duas aulas com o mesmo id.");
const assuntos = varios(frase(60), 60, "Deixe pelo menos um assunto.");
const area = z.strictObject({ suporte: assuntos, problema: assuntos }), areaDesligada = z.strictObject({ suporte: guardados(frase(60), 60), problema: guardados(frase(60), 60) });
const pergunta = z.strictObject({ q: frase(160), a: frase(600) });
const perguntas = varios(pergunta, 30, "Deixe pelo menos uma dúvida ligada.");
const novidades = z.array(frase(160)).max(12);
const linhas = varios(frase(200), 10, "Deixe pelo menos uma linha em cada parte.");

const pares = z.array(z.tuple([frase(80), frase(300)])).min(1).max(12);
const documento = z.strictObject({ title: frase(80), lead: frase(3000), summary: z.array(frase(3000)).min(1).max(15),
  sections: semRepetir({ title: frase(100), body: z.array(z.union([frase(3000), z.array(frase(3000)).min(1).max(30)])).min(1).max(40) }, 60) });
/** "0.2.4-31" também é uma versão: valem os dois primeiros números. */
const numeroDe = (v) => v.split(".").map((n) => parseInt(n, 10));
const maior = (a, b) => { const [x, y] = [numeroDe(a), numeroDe(b)]; return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };

const EXEMPLO = /@(?:[^@]*\.)?(?:exemplo|example|teste?)\.|^(?:teste?|exemplo)@/i, vazio = z.literal("");
const emailOuVazio = z.union([vazio, email.refine((v) => !EXEMPLO.test(v), "Este e-mail é de exemplo. Use o de verdade.")], { error: (i) => i.errors?.at(-1)?.[0]?.message ?? "Confira o e-mail." });
/** Com ou sem 55 e máscara. Guarda com 55, que é como o wa.me abre. */
const semPais = (v) => digitos(v).replace(/^55(?=\d{10,11}$)/, "");
const repetido = (n) => /^(\d)\1+$/.test(n.slice(2));
const whatsapp = texto(20).refine((v) => !v || (ehTelefone(semPais(v)) && !repetido(semPais(v))), "Confira o WhatsApp: DDD e número.").transform((v) => (v ? `55${semPais(v)}` : ""));
const telefone = texto(20).refine((v) => !v || /^0800\d{6,7}$/.test(digitos(v)) || (ehTelefone(semPais(v)) && !repetido(semPais(v))), "Confira o telefone: DDD e número, ou 0800.").transform((v) => (digitos(v).startsWith("0800") ? digitos(v) : semPais(v)));
const cnpj = texto(18).transform(limparCnpj).refine((v) => !v || ehCnpj(v), "Este CNPJ não existe. Confira os números.");
/** Só a própria rede: link trocado levaria o cliente a uma página falsa. */
const daRede = ({ rede: nome, url }) => { try { const u = new URL(url); return u.protocol === "https:" && !u.username && !u.password && !u.port && REDES[nome].some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`)); } catch { return false; } };
const rede = z.strictObject({ rede: z.enum(Object.keys(REDES), "Escolha a rede na lista."), url: frase(200) }).refine(daRede, "Use o endereço da própria rede, começando com https://.");
/** O id e a ordem das etapas são do código. */
const etapas = z.array(z.tuple([z.string(), frase(40), frase(100)])).refine((l) => l.map(([id]) => id).join() === CAMISETA.etapas.retirada.map(([id]) => id).join(), "As etapas não mudam. Troque só o nome e o texto.");

/** Canal de aviso obrigatório não entra nem para dizer que está ligado: assim a recusa explica o motivo. */
const canaisDe = (a) => Object.fromEntries(Object.keys(CANAIS_AVISO).map((c) => [c, desligaveis(a).includes(c) ? z.boolean("Diga se este canal fica ligado.")
  : z.undefined(a.fixo ? `Este aviso é de ${PORQUE_FIXO[a.fixo]}: não dá para desligar.` : "Este aviso não sai por aqui.").optional()]));

const igual = (v) => v.toLocaleLowerCase("pt-BR");
/** Uma lista do painel. O nome também não se repete: o aplicativo pode mandar por ele. */
const lista = (chaveDe, nomeDe, campos = {}) => z.array(z.strictObject({ id: chave, nome: frase(60), ...(campos.uso ? {} : { ligado: z.boolean("Diga se este item fica ligado.") }), ...campos })).max(60, "Use até 60 itens.").superRefine((l, ctx) => {
  const erro = (path, message) => ctx.addIssue({ code: "custom", path, message });
  l.forEach((x, i) => { if (l.findIndex((y) => y.id === x.id) < i) erro([i, "id"], "Há dois itens com o mesmo id."); if (l.findIndex((y) => igual(y.nome) === igual(x.nome)) < i) erro([i, "nome"], "Há dois itens com o mesmo nome."); });
  if (campos.uso) l.forEach((x, i) => {
    if (SEMPRE_EXIGIDOS[nomeDe].includes(x.id) && x.uso !== "exigido") erro([i, "uso"], `"${x.nome}" é sempre exigido: é com ele que se confere quem a pessoa é e se ela tem a idade mínima.`);
    if (x.id === "procuracao" && x.uso === "desligado") erro([i, "uso"], "A procuração pode ser exigida ou opcional. Desligada, quem representa a empresa não teria como enviar.");
  });
  for (const id of FIXOS[chaveDe][nomeDe]) { const i = l.findIndex((x) => x.id === id); if (!l[i]?.ligado) erro(i < 0 ? [] : [i, "ligado"], `"${l[i]?.nome ?? id}" não pode sair nem ser desligado. Troque só o texto.`); }
  if (!l.some(estaLigado)) erro([], "Deixe pelo menos um item ligado.");
});
const doDocumento = { ajuda: frase(160), texto: frase(400), tipo: frase(60), soFoto: z.boolean("Diga se só vale foto."), uso: z.enum(Object.keys(EXIGENCIA), "Escolha exigido, opcional ou desligado.") };
const listasDe = (chaveDe, campos) => z.strictObject(Object.fromEntries(Object.keys(FIXOS[chaveDe]).map((l) => [l, lista(chaveDe, l, campos)])));

const tamanhos = semRepetir({ nome: frase(60), ligado: z.boolean("Diga se este tamanho fica ligado.") }, 60).refine((l) => l.some((t) => t.ligado), "Deixe pelo menos um tamanho ligado.")
  .refine((l) => new Set(l.map((t) => igual(t.nome))).size === l.length, "Há dois tamanhos com o mesmo nome.");

export const POR_CHAVE = {
  motivos: listasDe("motivos"), opcoes: listasDe("opcoes"), documentos: listasDe("documentos", doDocumento), lgpd: listasDe("lgpd", { texto: texto(160) }),
  // O nome vai como motivo, e as rotas pedem 10 letras.
  motivosDaEquipe: listasDe("motivosDaEquipe", { nome: frase(60).min(10, "Explique em pelo menos 10 letras. A pessoa vai ler.") }),
  recusas: listasDe("recusas", { grupo: z.enum(["envio", "fraude"], "Escolha envio ou fraude."), texto: frase(300) })
    .refine(({ itens }) => ["envio", "fraude"].every((g) => itens.some((i) => i.grupo === g && i.ligado)), { path: ["itens"], error: "Deixe ligado pelo menos um motivo de envio e um de fraude." }),
  bloqueio: z.strictObject({ divida: frase(200), equipe: frase(200), motivo: frase(60), vencida: frase(120) }),
  situacoes: z.strictObject({ enviado: frase(40), atendimento: frase(40), respondido: frase(40), encerrado: frase(40) }),
  limites: z.strictObject(Object.fromEntries(Object.entries(FAIXA_DO_LIMITE).map(([k, [, , min, max]]) => { const erro = `Use um número de ${min} a ${max}.`; return [k, z.number(erro).int(erro).min(min, erro).max(max, erro)]; }))),
  // Missão antiga aponta para a função pelo id: dá para desligar, e não para tirar.
  funcoes: semRepetir({ nome: frase(40).regex(/^[\p{L}\d ]+$/u, "No nome, use só letras, números e espaço."), centavos: z.number("Diga o valor da hora em centavos.").int().min(100, "O valor da hora é baixo demais.").max(100_000, "O valor da hora é alto demais."),
    curso: z.boolean().optional(), conquista: z.enum(["confianca", "pontual"]).optional(), ativa: z.boolean().optional(), nota: z.number().min(0).max(5).refine((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-6, "Use uma casa depois da vírgula.").optional(), texto: z.union([z.literal(""), frase(280)]).optional(),
    regras: REGRAS_DA_FUNCAO.optional() }, 60)
    .refine((l) => [...FUNCOES_PADRAO, ...FUNCOES].every((f) => l.some((x) => x.id === f.id)), "Não dá para tirar uma função que já existe. Desligue: ela some das missões novas.")
    .refine((l) => l.some((f) => f.ativa !== false), "Deixe pelo menos uma função ligada.")
    .transform((l) => l.map(({ regras, ...f }) => ({ ...f, ...(regras && Object.keys(regras).length && { regras }) }))),
  regras: REGRAS,
  legal: z.strictObject({
    versao: z.string().regex(/^\d{1,3}\.\d{1,3}$/, "Versão no formato 1.0.").refine((v) => maior(v, VERSAO_LEGAL), { error: () => `Use uma versão maior que a ${VERSAO_LEGAL}.` }),
    data: frase(40), minuta: z.boolean(), mudancas: z.strictObject({ autonomo: pares, empresa: pares }), textos: z.strictObject({ termos: documento, privacidade: documento, "conta-propria": documento }),
    // Em JSON, lista dentro de lista também começa com [[, mas é seguida de aspas.
  }).refine((l) => l.minuta || !/\[\[(?!["[])/.test(JSON.stringify(l)), "Ainda há partes entre [[ e ]] para preencher. Preencha, ou deixe marcado que é minuta."),
  // A reserva procura o curso pelo id: sem um deles, a missão que pede o curso ficaria travada.
  cursos: semRepetir({ name: frase(60), minutes: z.number("Use de 1 a 120 minutos.").int("Use de 1 a 120 minutos.").min(1, "Use de 1 a 120 minutos.").max(120, "Use de 1 a 120 minutos."), points: z.array(frase(300)).max(12, "Use até 12 itens."), lessons: aulas.optional(),
    way: z.enum(["app", "presencial", "ambos"], "Escolha como a pessoa faz o curso.").optional(), by: z.enum(["ponto", "empresa"], "Escolha quem dá o treinamento.").optional(), card: z.boolean().optional() }, 60)
    .refine((l) => l.every((c) => c.way === "presencial" || c.points.length || c.lessons?.length), "Ponha pelo menos uma aula ou um cuidado em cada curso.")
    .refine((l) => [...TRAININGS, ...FUNCOES.filter((f) => f.curso)].every((t) => l.some((x) => x.id === t.id)), "Não dá para tirar um curso que já existe. Mude o texto dele."),
  dicas: semRepetir({ about: z.enum(ASSUNTOS_DA_DICA, "Escolha o assunto da dica."), title: frase(60), text: frase(280) }, 100),
  frases: semRepetir({ text: frase(280) }, 400),
  versiculos: semRepetir({ ref: frase(60), text: frase(400) }, 400),
  assuntos: z.strictObject({ autonomo: area, empresa: area, desligados: z.strictObject({ autonomo: areaDesligada, empresa: areaDesligada }).optional() }),
  novidades: z.strictObject({ versao: z.string().regex(/^\d+\.\d+\.\d+$/, "Versão no formato 1.2.3."), autonomo: novidades, empresa: novidades }),
  duvidas: z.strictObject({ trabalhar: perguntas, empresa: perguntas, desligadas: z.strictObject({ trabalhar: guardados(pergunta, 30), empresa: guardados(pergunta, 30) }).optional() }),
  emergencia: semRepetir({ name: frase(30), text: frase(80), number: z.string().regex(/^\d{3,11}$/, "Só os números do telefone.") }, 8),
  contatos: z.strictObject({ whatsapp, whatsappMensagem: texto(200), telefone, email: emailOuVazio, horario: texto(200), endereco: texto(200),
    redes: z.array(rede).max(6, "Use até 6 redes.").refine((l) => new Set(l.map((r) => r.rede)).size === l.length, "Cada rede aparece uma vez só.") }),
  empresa: z.strictObject({ razao: texto(200), cnpj, endereco: texto(200), rodape: texto(200), papel: texto(200), nomeDaTaxa: frase(200) }),
  papeis: z.strictObject(Object.fromEntries(Object.keys(PAPEIS).map((id) => [id, z.strictObject({ titulo: frase(60), observacao: texto(300) })]))),
  privacidade: z.strictObject({ encarregado: texto(200), email: emailOuVazio }),
  // O nome vai no cabeçalho do e-mail: aspas, sinais e quebra de linha mudariam quem envia.
  remetente: z.strictObject({ nome: frase(60).regex(/^[^<>"@\\\n]+$/, "No nome, não use @, aspas nem os sinais < e >."), resposta: emailOuVazio }),
  // Sem o que não pode sair: quem confere os {dados} é conteudos-conferir.service.js.
  emails: z.strictObject(Object.fromEntries(Object.entries(EMAILS).map(([modelo, { partes }]) => [modelo, z.strictObject(Object.fromEntries(partes.map(([campo, , , { max, vazio: podeFaltar }]) => [campo, podeFaltar ? texto(max) : frase(max)])))]))),
  avisos: z.strictObject(Object.fromEntries(Object.entries(AVISOS).map(([id, a]) => [id, z.strictObject({ ...Object.fromEntries(Object.keys(a.textos).map((k) => [k, frase(TAMANHO_AVISO[k])])), ...canaisDe(a) })
    .refine((v) => !a.umFica || a.canais.some((c) => v[c]), { path: ["sino"], error: "Este aviso muda o dia de quem recebe. Deixe pelo menos um canal ligado, como o sino." })]))),
  // `imagem`: o arquivo já enviado, conferido em conteudos-conferir.service.js. Vazio: nenhuma.
  seguro: z.strictObject({ valendo: z.boolean(), aviso: texto(200), cobre: linhas, naoCobre: linhas, passos: linhas, passoEmpresa: frase(200), dados: varios(z.tuple([frase(40), frase(160)]), 8, "Deixe pelo menos um dado do seguro."), nota: texto(300), imagem: z.literal("").or(z.uuid("Envie a imagem de novo.")) }),
  camiseta: z.strictObject({ local: frase(200), etapas: z.strictObject({ retirada: etapas, entrega: etapas }), tamanhos }),
  comunidade: FORMATO_DA_COMUNIDADE,
};
export const CHAVES = Object.keys(POR_CHAVE);
