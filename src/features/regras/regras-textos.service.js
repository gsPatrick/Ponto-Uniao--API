/**
 * Onde cada regra aparece nos termos e nas dúvidas. O texto do código usa {chaves} e acompanha a regra sozinho.
 * Só fica velho o texto que a equipe reescreveu no painel com o número à mão: é esse que `textosACorrigir` aponta.
 */
import { EDITAVEL } from "../../config/conteudo/index.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";

/** As chaves que mudam com cada regra. Quem escreve a frase é config/regras-texto/frases.js; o teste confere uma a uma. */
export const CHAVES = {
  LOCALIZACAO_LIGADA: ["localizacao_missao", "localizacao_dado"], LOCALIZACAO_OBRIGATORIA: ["localizacao_missao"], LOCALIZACAO_GUARDA_DIAS: ["localizacao_missao"],
  CONFIRMA_DE_H: ["confirmar_entre", "confirmar_de"], CONFIRMA_ATE_H: ["confirmar_entre", "confirmar_ate"], SUSPENSAO_SEM_CONFIRMAR_H: ["sem_confirmar"], CANCELA_ATE_H: ["cancelar_ate"],
  SUSPENSAO_DIAS: ["faltas", "faltas_tempo", "faltas_conta"], FALTAS_JANELA_DIAS: ["faltas_janela", "faltas_tempo", "faltas_conta"], TOLERANCIA_MIN: ["tolerancia"], EXTRA_MAX_H: ["hora_extra"], RESERVA_DIAS: ["reservar_dias"],
  SEGUIDAS_MAX: ["seguidas"], SEGUIDAS_ESCOPO: ["seguidas"], SEGUIDAS_PAUSA_DIAS: ["seguidas"], REPASSE_DIA_SEMANA: ["repasse", "repasse_dia"], REPASSE_FERIADO: ["repasse_feriado"],
  TAXA_ANTECIPACAO_PCT: ["antecipar", "antecipacao"], FATURA_LIGADA: ["pagar", "separa", "separa_resumo", "separa_duvida", "sem_saldo", "manter_saldo", "resto_volta", "falta_volta"],
  ANTECIPACAO_LIGADA: ["antecipacao", "antecipar_como", "e_antecipacao"], CURSOS_LIGADOS: ["exigencias", "exigencias_curso", "carteira", "carteira_curso", "pedir_curso"], SEGURO_LIGADO: ["seguro"],
  NOTAS_MINIMAS: ["exigencias_curso"], COBRANCA_TAXA: ["taxa_de_onde", "resto_volta", "falta_volta"], FUNCOES: ["funcoes"], RECARGA_MIN: ["recarga_min"], GUARDA_ACESSO_MESES: ["acesso_meses"], GUARDA_DOCUMENTOS_MESES: ["documentos_guarda"], GUARDA_CONTRATO_MESES: ["contrato_guarda"], SEGURO_ANTES_H: ["seguro_horas"], SEGURO_DEPOIS_H: ["seguro_horas"],
};
/** { termos, privacidade, "conta-propria", duvidas }, cada um em um texto só. */
const partes = ({ legal, duvidas }) => Object.fromEntries(Object.entries({ ...legal.textos, duvidas }).map(([onde, x]) => [onde, JSON.stringify(x)]));
const DO_CODIGO = partes(EDITAVEL);
const chavesEm = (texto, regra) => (CHAVES[regra] ?? []).filter((k) => texto.includes(`{${k}}`));
export const citadaEm = (regra) => Object.keys(DO_CODIGO).filter((onde) => chavesEm(DO_CODIGO[onde], regra).length);
/** [{ regra, onde }] só do que a equipe reescreveu sem a chave. Vazio quando todos acompanham sozinhos. */
export async function textosACorrigir(mudancas) {
  const [legal, duvidas] = await Promise.all(["legal", "duvidas"].map((chave) => conteudoAgora(chave)));
  if (legal.inicial && duvidas.inicial) return [];
  const agora = partes({ legal: legal.valor, duvidas: duvidas.valor });
  return mudancas.map(({ regra }) => ({ regra, onde: citadaEm(regra).filter((onde) => chavesEm(DO_CODIGO[onde], regra).some((k) => !(agora[onde] ?? "").includes(`{${k}}`))) })).filter((t) => t.onde.length);
}
