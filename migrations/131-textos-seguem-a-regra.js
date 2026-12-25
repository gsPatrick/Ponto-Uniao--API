/**
 * Os textos iniciais dos termos e das dúvidas passam a usar as {chaves} que mudam a frase inteira: parte desligada, fatura ligada, uma suspensão só, funções do painel.
 * Com as regras de sempre, a pessoa lê as mesmas palavras. Quem já aceitou continua lendo a versão que aceitou, que não é alterada.
 * Termos reescritos pela equipe ficam como estão.
 */
import { trocarNoInicial, voltarNoInicial } from "../src/utils/conteudo-inicial.js";

const TROCAS = {
  legal: [
    ["pedem treinamento, experiência comprovada, nota mínima ou uma conquista. A carteira de trabalho digital, se a pessoa quiser enviar, serve só para comprovar experiência e pode dispensar o curso.", "pedem {exigencias}. {carteira}"],
    ["manter saldo para as missões que publicar e pagar em dia o que dever.", "{manter_saldo}"],
    ["O tempo depende das faltas {faltas_janela}: {faltas}.", "{faltas_tempo}"],
    ["{pagar} O valor da missão é separado ao publicar. Lugar vazio, falta e hora não trabalhada voltam para o saldo.", "{pagar} {separa}"],
    ["Sem saldo, a empresa não publica novas missões.", "{sem_saldo}"],
    ["{antecipar} Quem quiser escolhe missões inteiras já confirmadas e vê o custo, o valor líquido e o prazo antes de aceitar.", "{antecipacao} {antecipar_como}"],
    ["{faltas}, conforme as faltas {faltas_janela}.", "{faltas_conta}."],
    ["Repasse e antecipação", "Repasse {e_antecipacao}"], ["{antecipar}", "{antecipacao}"],
    ["{pagar} O valor é separado ao publicar, e o que não for usado volta.", "{pagar} {separa_resumo}"],
    ["Ela entra por cima do valor das pessoas. {taxa}", "{taxa_de_onde} {taxa}"], ["O valor e a taxa voltam para o saldo.", "{falta_volta}"],
  ],
  duvidas: [
    ["{antecipar}", "{antecipacao}"], ["{faltas}, conforme as faltas {faltas_janela}.", "{faltas_conta}."], ["Ainda vai ser definido.", "{seguro}"],
    ["pedem curso, nota mínima ou uma conquista. Se você já trabalhou na função, pode enviar a carteira de trabalho digital no lugar do curso.", "pedem {exigencias_curso}. {carteira_curso}"],
    ["Operador de caixa, reposição, estoque, padaria, açougue, limpeza, embalagem, carga e outras funções feitas na loja.", "{funcoes}"],
    ["{pagar} O valor é separado quando você publica. O que não for usado, por lugar vazio, falta ou hora não trabalhada, volta para o saldo.", "{pagar} {separa_duvida}"],
    ["Você também pode pedir treinamento para a função.", "{pedir_curso}"], ["O resto volta para o saldo, com a taxa.", "{resto_volta}"],
  ],
};
export async function up(sql) { for (const [chave, trocas] of Object.entries(TROCAS)) await trocarNoInicial(sql, chave, trocas, "A frase passa a acompanhar a regra"); }
/** O texto de antes volta como versão nova: versão de conteúdo não some. */
export async function down(sql) { for (const [chave, trocas] of Object.entries(TROCAS)) await voltarNoInicial(sql, chave, trocas); }
