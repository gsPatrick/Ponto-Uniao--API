/** O texto de cada aviso, com o que a equipe escreveu. Texto guardado que não serve mais nunca segura o aviso: ele sai com o inicial. */
import { AVISOS, TEXTOS_AVISO } from "../../config/conteudo/avisos.js";
import { env } from "../../config/env.js";
import { invalido } from "../../utils/app-error.js";
import { acusa, taxaEscrita } from "../../utils/conteudo-texto.js";
import { log } from "../../utils/log.js";
import { conteudoAgora, conteudoDe } from "../conteudo/conteudos-ler.service.js";
import { taxasDaEmpresa } from "../regras/taxas.service.js";
import { tipoDe } from "./avisos-regras.service.js";

const DADO = /\{([^{}]*)\}/g;
/** O que a equipe digita na hora da decisão e vai dentro do aviso. */
const DIGITADOS = ["motivo", "turma", "lugar"];
/** Quem está fora da equipe lê o aviso. Aqui a decisão inteira volta atrás, e a tela mostra o campo. */
function conferirDigitados(area, dados) {
  for (const campo of DIGITADOS.filter((k) => dados[k])) {
    if (acusa(dados[campo])) throw invalido("dado-invalido", "Não acuse: quem recebe o aviso lê este texto. Escreva sem falar em fraude.", { campo });
    const taxa = area !== "empresa" && taxaEscrita(dados[campo], taxasDaEmpresa());
    if (taxa) throw invalido("dado-invalido", `Tire "${taxa}": quem trabalha vai ler este texto.`, { campo, trecho: taxa });
  }
}
/** Texto que já estava guardado, como o motivo antigo de um bloqueio: a frase que acusa não vai junto. */
export const semAcusacao = (t) => (acusa(t) ? t.split(/(?<=[.!?])\s+/).filter((f) => !acusa(f)).join(" ") : t);

function textoDe(modelo, valor, campo) {
  const { chaves, pede } = AVISOS[modelo], t = valor?.[modelo]?.[campo];
  const serve = typeof t === "string" && t && [...t.matchAll(DADO)].every(([, k]) => chaves.includes(k)) && (campo !== "texto" || pede.every((k) => t.includes(`{${k}}`)));
  return serve ? t : TEXTOS_AVISO[modelo][campo];
}
function preencher(modelo, texto, dados) {
  return texto.replace(DADO, (_, k) => {
    if (dados[k] === undefined || dados[k] === null) {
      if (env.teste) throw new Error(`Aviso "${modelo}" sem o dado "${k}".`);
      log.error({ modelo, dado: k }, "aviso sem um dado"); return "";
    }
    return k === "explicacao" ? semAcusacao(String(dados[k])) : String(dados[k]);
  }).replace(/\s{2,}/g, " ").trim();
}
/** { titulo, texto, botao }, só com o que o aviso tem. `valor`: a chave `avisos`. */
export function montarCom(modelo, dados, valor) {
  if (!AVISOS[modelo]) throw new Error(`O aviso "${modelo}" não existe em config/conteudo/avisos.js.`);
  return Object.fromEntries(Object.keys(TEXTOS_AVISO[modelo]).filter((k) => typeof TEXTOS_AVISO[modelo][k] === "string").map((campo) => [campo, preencher(modelo, textoDe(modelo, valor, campo), dados)]));
}
/** Só o título, para o que o sino calcula na hora: a linha de baixo é da missão ou do dinheiro. */
export const tituloCom = (modelo, dados, valor) => preencher(modelo, textoDe(modelo, valor, "titulo"), dados);
/** Aviso obrigatório vai por todos os canais dele, mesmo se alguém gravar o contrário. O que muda o dia da pessoa, com tudo desligado, fica no sino. */
export function ligado(modelo, valor, canal) {
  const a = AVISOS[modelo], ligou = (c) => valor?.[modelo]?.[c] !== false;
  if (!a.canais.includes(canal) || a.fixo) return a.canais.includes(canal);
  return ligou(canal) || (a.umFica && canal === "sino" && !a.canais.some(ligou));
}

/** Pronto para gravar em `eventos`: o texto fica como nasceu, e a versão diz de onde ele veio. */
export async function montarEvento(modelo, dados = {}, transaction) {
  const { versao, valor } = await conteudoAgora("avisos", transaction), { area, tipo } = AVISOS[modelo] ?? {};
  conferirDigitados(area, dados);
  const { titulo, texto } = montarCom(modelo, dados, valor);
  return { modelo, tipo, titulo, texto, conteudoVersao: versao, noSino: ligado(modelo, valor, "sino") };
}
/** Um pedaço de texto que entra em outro aviso. */
export const pedaco = async (modelo, dados = {}, transaction) => montarCom(modelo, dados, (await conteudoAgora("avisos", transaction)).valor).texto;

/** O que valia quando o aviso nasceu. Aviso sem modelo (faturas e documentos, por enquanto) usa o do tipo. */
const valorDe = (evento, transaction) => conteudoDe("avisos", evento.conteudoVersao, transaction);
export const canalLigado = async (evento, canal, transaction) => !evento.modelo || !AVISOS[evento.modelo] || ligado(evento.modelo, await valorDe(evento, transaction), canal);
export const botaoDe = async (area, evento) => (evento.modelo && AVISOS[evento.modelo] ? textoDe(evento.modelo, await valorDe(evento), "botao") : tipoDe(area, evento.tipo).botao);
