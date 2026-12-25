/** O formato de cada conteúdo que a equipe pode trocar. Chave fora daqui não existe. */
import { z } from "zod";
import TRAININGS from "../../config/conteudo/cursos.js";
import { SUBJECTS } from "../../config/conteudo/dicas.js";
import { FUNCOES, FUNCOES_PADRAO } from "../../config/funcoes.js";
import { VERSAO_LEGAL } from "../../config/regras.js";
import { texto } from "../../utils/campos.js";
import { semChaveErrada } from "./chaves-do-texto.js";
import { REGRAS } from "./equipe-regras.constants.js";

export const ASSUNTOS_DA_DICA = SUBJECTS.map(([id]) => id).filter((id) => id !== "todas");
const frase = (max) => texto(max).min(1, "Preencha todos os textos.");
const chave = z.string().regex(/^[a-z0-9-]{1,40}$/, "Use só letras minúsculas, números e traço no id.");
const semRepetir = (campos, max) => z.array(z.strictObject({ id: chave, ...campos })).min(1, "Deixe pelo menos um item.").max(max).refine((l) => new Set(l.map((x) => x.id)).size === l.length, "Há dois itens com o mesmo id.");
const assuntos = z.array(frase(60)).min(1, "Deixe pelo menos um assunto.").max(12);
const area = z.strictObject({ suporte: assuntos, problema: assuntos });
const perguntas = z.array(z.strictObject({ q: frase(160), a: frase(600) })).min(1).max(30);
const novidades = z.array(frase(160)).max(12);
const linhas = z.array(frase(200)).min(1).max(10);

const pares = z.array(z.tuple([frase(80), frase(300)])).min(1).max(12);
const documento = z.strictObject({ title: frase(80), lead: frase(300), summary: z.array(frase(300)).min(1).max(15),
  sections: semRepetir({ title: frase(100), body: z.array(z.union([frase(3000), z.array(frase(1000)).min(1).max(30)])).min(1).max(40) }, 60) });
const numeroDe = (v) => v.split(".").map(Number);
const maior = (a, b) => { const [x, y] = [numeroDe(a), numeroDe(b)]; return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };

export const POR_CHAVE = {
  // Missão antiga aponta para a função pelo id: dá para desligar, e não para tirar.
  funcoes: semRepetir({ nome: frase(40).regex(/^[\p{L}\d ]+$/u, "No nome, use só letras, números e espaço."), centavos: z.number("Diga o valor da hora em centavos.").int().min(100, "O valor da hora é baixo demais.").max(100_000, "O valor da hora é alto demais."),
    curso: z.boolean().optional(), conquista: z.enum(["confianca", "pontual"]).optional(), ativa: z.boolean().optional() }, 60)
    .refine((l) => [...FUNCOES_PADRAO, ...FUNCOES].every((f) => l.some((x) => x.id === f.id)), "Não dá para tirar uma função que já existe. Desligue com ativa: false.")
    .refine((l) => l.some((f) => f.ativa !== false), "Deixe pelo menos uma função ligada."),
  regras: REGRAS,
  legal: z.strictObject({
    versao: z.string().regex(/^\d{1,3}\.\d{1,3}$/, "Versão no formato 1.0.").refine((v) => maior(v, VERSAO_LEGAL), { error: () => `Use uma versão maior que a ${VERSAO_LEGAL}.` }),
    data: frase(40), mudancas: z.strictObject({ autonomo: pares, empresa: pares }), textos: z.strictObject({ termos: documento, privacidade: documento, "conta-propria": documento }),
    // Em JSON, lista dentro de lista também começa com [[, mas é seguida de aspas.
  }).refine((l) => !/\[\[(?!["[])/.test(JSON.stringify(l)), "Ainda há partes entre [[ e ]] para preencher.")
    .superRefine(semChaveErrada((l) => [[l.textos], [l.mudancas.autonomo], [l.mudancas.empresa, "empresa"]])),
  // A reserva procura o curso pelo id: sem um deles, a missão que pede o curso ficaria travada.
  cursos: semRepetir({ name: frase(60), minutes: z.number().int().min(1).max(120), points: z.array(frase(300)).min(1).max(12) }, 60)
    .refine((l) => [...TRAININGS, ...FUNCOES.filter((f) => f.curso)].every((t) => l.some((x) => x.id === t.id)), "Não dá para tirar um curso que já existe. Mude o texto dele."),
  dicas: semRepetir({ about: z.enum(ASSUNTOS_DA_DICA), title: frase(60), text: frase(280) }, 100),
  frases: semRepetir({ text: frase(280) }, 400),
  versiculos: semRepetir({ ref: frase(60), text: frase(400) }, 400),
  assuntos: z.strictObject({ autonomo: area, empresa: area }),
  novidades: z.strictObject({ versao: z.string().regex(/^\d+\.\d+\.\d+$/, "Versão no formato 1.2.3."), autonomo: novidades, empresa: novidades }),
  duvidas: z.strictObject({ trabalhar: perguntas, empresa: perguntas }).superRefine(semChaveErrada((d) => [[d.trabalhar], [d.empresa, "empresa"]])),
  emergencia: semRepetir({ name: frase(30), text: frase(80), number: z.string().regex(/^\d{3,11}$/, "Só os números do telefone.") }, 8),
  whatsapp: z.strictObject({ number: z.string().regex(/^(\d{10,13})?$/, "Só números, com DDD."), sample: frase(20) }),
  seguro: z.strictObject({ valendo: z.boolean(), aviso: texto(200), cobre: linhas, naoCobre: linhas, passos: linhas, passoEmpresa: frase(200), dados: z.array(z.tuple([frase(40), frase(160)])).min(1).max(8), nota: texto(300) }),
  localCamiseta: frase(200),
};
export const CHAVES = Object.keys(POR_CHAVE);
