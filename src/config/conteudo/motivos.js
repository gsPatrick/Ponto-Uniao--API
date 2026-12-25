/** Motivos e opções que as telas oferecem. Mudam no painel (listas.js); aqui estão os iniciais. `reserva` ainda é fixa, e `atrasos` é regra. */
import { regra } from "../regras.js";

const iguais = (lista) => lista.map((m) => [m, m]);
export const MOTIVOS = {
  acertoDeHoras: [["esqueci", "Esqueci"], ["codigo", "O código não funcionou"], ["responsavel", "Não achei o responsável"], ["celular", "Fiquei sem celular ou internet"], ["outro", "Outro motivo"]],
  entradaNegada: [["cheio", "Disseram que o lugar já foi ocupado"], ["cadastro", "Não acharam meu nome"], ["funcao", "Queriam outra função"], ["roupa", "Roupa ou documento"], ["outro", "Outro motivo"]],
  falta: [["saude", "Problema de saúde"], ["transporte", "Transporte"], ["familia", "Emergência na família"], ["loja", "A loja me dispensou"], ["erro", "Eu fui trabalhar"], ["outro", "Outro motivo"]],
  ganho: iguais(["Horas a menos", "Valor por hora errado", "Missão que falta", "Outro motivo"]),
  fatura: iguais(["Horas a mais", "A pessoa não veio", "Valor errado", "Cobrada duas vezes", "Outro"]),
  nota: iguais(["Não trabalhei neste dia", "A nota foi por engano", "O comentário não é verdade", "Fui tratado mal"]),
  get atrasos() { return regra.ATRASOS; }, // do painel
};
export const OPCOES = {
  gastos: iguais(["Transporte", "Alimentação", "Uniforme", "Celular", "Outro"]),
  reserva: [["0", "Nada"], ["5", "5%"], ["10", "10%"], ["15", "15%"], ["20", "20%"], ["30", "30%"]],
  transporte: [["pe", "A pé"], ["bicicleta", "Bicicleta"], ["onibus", "Transporte público"], ["moto", "Moto"], ["carro", "Carro"]],
  experiencia: ["Atendimento", "Supermercado", "Restaurante", "Limpeza", "Estoque", "Vendas", "Eventos", "Entregas"],
  segmentos: [["mercado", "Mercado"], ["atacado", "Atacado"], ["padaria", "Padaria"], ["farmacia", "Farmácia"], ["loja", "Loja"], ["outro", "Outro"]],
  papeis: { dono: ["Responsável", "Pode tudo, inclusive excluir a conta."], gerente: ["Gerente", "Publica missões, confirma horas e avalia."], financeiro: ["Financeiro", "Vê gastos e faturas. Não publica."] },
};
