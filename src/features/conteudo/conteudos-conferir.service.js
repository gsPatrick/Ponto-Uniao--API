/** Confere um conteúdo antes de salvar: o formato da chave e o que vale para todo texto. O erro diz o campo, pelo caminho: "trabalhar.0.a". */
import { ehPresencial } from "../../config/conteudo/cursos.js";
import { campoDe } from "../../config/conteudo/campos.js";
import { desligar, LISTAS } from "../../config/conteudo/listas.js";
import { invalido, naoPermitido } from "../../utils/app-error.js";
import { acusa, limparTudo, pontas, taxaEscrita, temCodigo, temSegredo } from "../../utils/conteudo-texto.js";
import { chavesErradas } from "../equipe-apoio/chaves-do-texto.js";
import { POR_CHAVE } from "../equipe-apoio/equipe-apoio.constants.js";
import { prenderArquivos } from "../cursos/aulas-arquivos.service.js";
import { prenderImagem } from "../seguro/seguro-imagem.service.js";
import { regrasAgora } from "../regras/regras.service.js";
import { taxasDaEmpresa } from "../regras/taxas.service.js";
import { conteudoAgora } from "./conteudos-ler.service.js";

/** A frase que entra no lugar da porcentagem. A empresa vê o número nas Regras, ao publicar e no saldo. */
export const FRASE_DA_TAXA = "Você vê a taxa antes de publicar.";
const erro = (campo, texto, extra) => { throw invalido("dado-invalido", texto, { campo, ...extra }); };

/** `taxas`: as que não podem aparecer escritas à mão. */
export function conferirTextos(chave, valor, taxas = taxasDaEmpresa()) {
  for (const [caminho, v] of pontas(valor)) {
    if (typeof v !== "string") continue;
    const campo = campoDe(chave, caminho.replace(/^desligad[oa]s\./, "")) ?? {}; // o que está desligado segue as mesmas regras
    if (temCodigo(v)) erro(caminho, "Use só texto, sem os sinais < e >.");
    const [errada] = chavesErradas(v, campo.chaves);
    if (errada) erro(caminho, `${errada} não existe${campo.chaves ? ". Toque em um dos nomes que aparecem embaixo do texto." : " neste campo. Escreva sem as chaves { }."}`);
    const falta = v && (campo.pede ?? []).find((k) => !v.includes(`{${k}}`));
    if (falta) erro(caminho, `Mantenha {${falta}}: sem ele, a mensagem fica sem a informação principal.`);
    const taxa = campo.livre ? "" : taxaEscrita(v, taxas);
    if (taxa) erro(caminho, `Tire "${taxa}": quem trabalha também lê este texto, e a taxa muda no painel. Use: "${FRASE_DA_TAXA}"`, { sugestao: FRASE_DA_TAXA, trecho: taxa });
    if (campo.neutro && acusa(v)) erro(caminho, "Não acuse: quem está em verificação lê este texto. Escreva sem falar em fraude.");
    if (campo.celular && temSegredo(v)) erro(caminho, "Este aviso aparece na tela bloqueada. Tire valores, documentos e códigos.");
  }
}
/** Limpa, confere e devolve pronto para guardar. `trava`: publicando, a taxa lida é a da transação. */
export async function conferirConteudo(chave, valor, transaction) {
  const lido = POR_CHAVE[chave].safeParse(limparTudo(valor));
  if (!lido.success) {
    const [i] = lido.error.issues, nossa = !/^(Invalid|Unrecognized|Too |Expected)/.test(i.message);
    erro(i.path.join(".") || i.keys?.[0] || "valor", nossa ? i.message : "Confira os dados e tente de novo.");
  }
  const { valores } = await regrasAgora(transaction);
  conferirTextos(chave, lido.data, taxasDaEmpresa(valores));
  return lido.data;
}
const FALTAM = [["empresa", "razao", "a razão social"], ["empresa", "cnpj", "o CNPJ"], ["empresa", "endereco", "o endereço da sede"], ["privacidade", "encarregado", "o encarregado dos dados"], ["privacidade", "email", "o e-mail do encarregado"]];
/** Item usado em registro antigo não some, e recusa não muda de grupo: um envio errado de ontem não vira suspeita hoje. */
async function conferirLista(chave, valor, transaction) {
  for (const [lista, itens] of Object.entries((await conteudoAgora(chave, transaction)).valor)) for (const antes of itens) {
    const i = valor[lista].findIndex((x) => x.id === antes.id);
    if (i < 0) throw naoPermitido("em-uso", `Não dá para tirar "${antes.nome}". Desligue: some da escolha, e quem já usou continua com o nome.`, { campo: lista });
    if (antes.grupo && valor[lista][i].grupo !== antes.grupo) throw naoPermitido("em-uso", `O tipo de "${antes.nome}" não muda. Desligue este e crie outro.`, { campo: `${lista}.${i}.grupo` });
  }
}
/** Voltando a uma versão antiga, o que nasceu depois dela fica na lista, desligado. */
export const comOsDeAgora = (chave, valor, agora) => (LISTAS.includes(chave) ? Object.fromEntries(Object.entries(valor).map(([l, itens]) => [l, [...itens, ...agora[l].filter((a) => !itens.some((x) => x.id === a.id)).map(desligar)]])) : valor);
/** O que depende de outra chave. Dentro da transação que publica, com a trava: ninguém troca a outra no meio. */
export async function conferirEntreChaves(chave, valor, transaction) {
  const de = async (outra) => (outra === chave ? valor : (await conteudoAgora(outra, transaction)).valor);
  if (LISTAS.includes(chave)) await conferirLista(chave, valor, transaction);
  if (chave === "seguro") await prenderImagem(valor.imagem, transaction);
  if (chave === "cursos") {
    await prenderArquivos(valor, (await conteudoAgora("cursos", transaction)).valor, transaction);
    const { valores } = await regrasAgora(transaction), preso = valores.FUNCOES.find((f) => f.curso && !valor.some((c) => c.id === f.id));
    const semTurma = !valores.TURMAS_LIGADAS && valores.FUNCOES.find((f) => f.curso && f.ativa !== false && ehPresencial(valor.find((c) => c.id === f.id)));
    if (semTurma) throw naoPermitido("turmas-desligadas", `As turmas estão desligadas, então ninguém conseguiria abrir ${semTurma.nome}. Ligue as turmas antes, em Partes ligadas e desligadas.`);
    if (preso) throw naoPermitido("em-uso", `A função ${preso.nome} depende de um curso que não está na lista. Mantenha esse curso na lista.`);
  }
  if (!["legal", "empresa", "privacidade"].includes(chave) || (await de("legal")).minuta) return;
  for (const [outra, campo, nome] of FALTAM) if (!(await de(outra))[campo]) throw naoPermitido("em-uso", chave === "legal" ? `Antes de tirar a marca de minuta, preencha ${nome}.` : `Os termos publicados citam ${nome}. Troque, mas não deixe vazio.`, { campo: chave === "legal" ? "minuta" : campo });
}
