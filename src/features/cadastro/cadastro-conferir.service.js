/** A mesma conferência das telas, refeita no servidor antes de enviar para análise. */
import { IDADE_MINIMA } from "../../config/regras.js";
import { AppError, naoPermitido } from "../../utils/app-error.js";
import { UFS, digitos, ehCelular, ehChaveAleatoria, ehCpf, ehNomeCompleto, ehTelefone, idade } from "../../utils/documentos.js";
import { agora } from "../../utils/relogio.js";
import { enderecoDoCep } from "../consultas/consultas.service.js";
import { NOME_ARQUIVO } from "./cadastro.constants.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const tem = (v) => !!v?.trim();
const DDD = "Digite o DDD e o número.";
const conferir = (lista) => { for (const [campo, ok, message] of lista) if (!ok) throw naoPermitido("cadastro-incompleto", message, { campo }); };

const endereco = (d) => [
  ["cep", digitos(d.cep || "").length === 8, "O CEP tem 8 números."],
  ["rua", tem(d.rua), "Escreva o nome da rua."], ["numero", tem(d.numero), "Sem número? Escreva SN."],
  ["bairro", tem(d.bairro), "Escreva o bairro."], ["cidade", tem(d.cidade), "Escreva a cidade."], ["uf", UFS.includes(d.uf), "Use a sigla do estado."],
];
/** Só o que é exigido de quem começou naquele dia (documentos/exigencia.service.js). */
const arquivos = (docs, prontos) => docs.filter((d) => d.exigido).flatMap((d) => d.papeis.map((p) => [p, !!prontos[p], `Falta enviar ${NOME_ARQUIVO[p] ?? `o documento "${d.nome}"`}.`]));

function autonomo(d, prontos, _, docs) {
  const anos = idade(d.nascimento || "", agora());
  conferir([
    ["nome", ehNomeCompleto(d.nome || ""), "Escreva nome e sobrenome, como no documento."],
    ["nascimento", !Number.isNaN(anos), "Digite uma data que existe."], ["nascimento", anos >= IDADE_MINIMA, `É preciso ter ${IDADE_MINIMA} anos ou mais.`],
    ["celular", ehCelular(d.celular || ""), DDD],
    ["mae", d.semMae || ehNomeCompleto(d.mae || ""), "Escreva o nome da mãe como está no documento."],
    ["contatoNome", tem(d.contatoNome) || !tem(d.contatoTelefone), "De quem é este telefone?"], ["contatoTelefone", !tem(d.contatoNome) || ehCelular(d.contatoTelefone || ""), DDD],
    ...endereco(d), ...arquivos(docs, prontos),
    ["pixCelular", d.pixTipo !== "celular" || ehCelular(d.pixCelular ?? d.celular), DDD],
    ["pixEmail", d.pixTipo !== "email" || d.pixEmail == null || EMAIL.test(d.pixEmail), "Falta algo no e-mail. Exemplo: nome@email.com"],
    ["pixChave", d.pixTipo !== "aleatoria" || ehChaveAleatoria(d.pixChave || ""), "A chave tem 32 letras e números, com traços."],
  ]);
}
function empresa(d, prontos, conta, docs) {
  const emails = (d.gestores || []).map((g) => g.email);
  conferir([
    ["nome", (d.nome || "").trim().length >= 3, "Escreva o nome da empresa."], ["segmento", tem(d.segmento), "Escolha o tipo de negócio."],
    ["telefone", ehTelefone(d.telefone || ""), DDD],
    ["respNome", ehNomeCompleto(d.respNome || ""), "Escreva nome e sobrenome, como no documento."], ["respCpf", ehCpf(d.respCpf || ""), "Este CPF não existe. Confira os números."], ["respCelular", ehCelular(d.respCelular || ""), DDD],
    ...arquivos(docs, prontos),
    ["unidade", (d.unidade || "").trim().length > 1, "Escreva o nome da unidade."], ...endereco(d),
    ["gestores", new Set([conta.email, ...emails]).size === emails.length + 1, "Há um e-mail repetido na equipe."],
    ["emailFatura", d.emailFatura == null || EMAIL.test(d.emailFatura), "Falta algo no e-mail do financeiro."],
  ]);
}
export async function conferirCadastro(cadastro, conta, prontos, docs) {
  const d = cadastro.dados;
  (cadastro.tipo === "autonomo" ? autonomo : empresa)(d, prontos, conta, docs);
  try { await enderecoDoCep(digitos(d.cep)); } catch (e) {
    // Consulta fora do ar não prende ninguém: a equipe confere.
    if (e instanceof AppError && e.statusCode === 404) throw naoPermitido("cadastro-incompleto", e.message, { campo: "cep" });
  }
}
