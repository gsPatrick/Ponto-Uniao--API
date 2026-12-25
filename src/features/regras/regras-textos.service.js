/**
 * Onde cada regra aparece nos termos e nas dúvidas. O texto do código usa {chaves} e acompanha a regra sozinho.
 * Só fica velho o texto que a equipe reescreveu no painel com o número à mão: é esse que `textosACorrigir` aponta.
 */
import { EDITAVEL } from "../../config/conteudo/index.js";
import { Conteudo } from "../../models/index.js";

/** As chaves que mudam com cada regra. Quem escreve a frase é config/regras-texto/frases.js; o teste confere uma a uma. */
export const CHAVES = {
  CONFIRMA_DE_H: ["confirmar_entre", "confirmar_de"], CONFIRMA_ATE_H: ["confirmar_entre", "confirmar_ate"], SUSPENSAO_SEM_CONFIRMAR_H: ["sem_confirmar"], CANCELA_ATE_H: ["cancelar_ate"],
  SUSPENSAO_DIAS: ["faltas"], FALTAS_JANELA_DIAS: ["faltas_janela"], TOLERANCIA_MIN: ["tolerancia"], EXTRA_MAX_H: ["hora_extra"], RESERVA_DIAS: ["reservar_dias"],
  SEGUIDAS_MAX: ["seguidas"], SEGUIDAS_ESCOPO: ["seguidas"], SEGUIDAS_PAUSA_DIAS: ["seguidas"], REPASSE_DIA_SEMANA: ["repasse", "repasse_dia"],
  TAXA_ANTECIPACAO_PCT: ["antecipar"], FATURA_LIGADA: ["pagar"], RECARGA_MIN: ["recarga_min"],
};
/** { termos, privacidade, "conta-propria", duvidas }, cada um em um texto só. */
const partes = ({ legal, duvidas }) => Object.fromEntries(Object.entries({ ...legal.textos, duvidas }).map(([onde, x]) => [onde, JSON.stringify(x)]));
const DO_CODIGO = partes(EDITAVEL);
const chavesEm = (texto, regra) => (CHAVES[regra] ?? []).filter((k) => texto.includes(`{${k}}`));
export const citadaEm = (regra) => Object.keys(DO_CODIGO).filter((onde) => chavesEm(DO_CODIGO[onde], regra).length);
/** [{ regra, onde }] só do que a equipe reescreveu sem a chave. Vazio quando todos acompanham sozinhos. */
export async function textosACorrigir(mudancas) {
  const linhas = await Conteudo.findAll({ where: { chave: ["legal", "duvidas"] }, attributes: ["chave", "valor"], raw: true });
  if (!linhas.length) return [];
  const agora = partes({ ...EDITAVEL, ...Object.fromEntries(linhas.map((l) => [l.chave, l.valor])) });
  return mudancas.map(({ regra }) => ({ regra, onde: citadaEm(regra).filter((onde) => chavesEm(DO_CODIGO[onde], regra).some((k) => !(agora[onde] ?? "").includes(`{${k}}`))) })).filter((t) => t.onde.length);
}
