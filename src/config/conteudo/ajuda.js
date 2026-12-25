/** Suporte, pedidos sobre os dados e contatos. Iguais às telas de Ajuda e de Documentos do front. */
export const ASSUNTOS = {
  autonomo: {
    suporte: ["Pagamento", "Cadastro", "Aplicativo", "Outro assunto"],
    problema: ["Horas erradas", "Falta de segurança", "Fui maltratado", "A loja cancelou"],
  },
  empresa: {
    suporte: ["Pagamento", "Cadastro", "Aplicativo", "Outro assunto"],
    problema: ["Ninguém reservou", "A pessoa não veio", "Horas erradas", "Conduta ou segurança"],
  },
};
export const SITUACOES = { enviado: "Enviado", atendimento: "Em atendimento", respondido: "Respondido", encerrado: "Encerrado" };
export const NOVIDADES = {
  versao: "0.1.0",
  autonomo: ["Início com a missão do momento e a sua semana.", "Check-in e check-out com o código da loja.", "Menu do seu jeito, no computador e no celular.", "Preferências que escolhem quais missões aparecem.", "Pedidos de suporte com conversa e situação."],
  empresa: ["Linha do dia com cada missão no próprio horário.", "Horas confirmadas de toda a equipe em um toque.", "Unidades e gestores em um lugar só.", "Limite de gasto por mês.", "Pedidos de suporte com conversa e situação."],
};
/** Sem número de verdade ainda: `number` vazio faz as telas mostrarem o exemplo. */
export const WHATSAPP = { number: "", sample: "(00) 00000-0000" };
export const EMERGENCIA = [
  { id: "samu", name: "SAMU", text: "Acidente ou mal-estar.", number: "192" },
  { id: "bombeiros", name: "Bombeiros", text: "Fogo ou resgate.", number: "193" },
  { id: "policia", name: "Polícia", text: "Ameaça ou violência.", number: "190" },
];
/** Direitos da LGPD que viram pedido. `tile` é a frase do cartão; sem ela, só aparece na folha. */
export const PEDIDOS_LGPD = [
  { id: "acesso", name: "Saber o que vocês têm" },
  { id: "partilha", icon: "user", name: "Saber com quem compartilham", tile: "A lista de empresas que recebem algum dado seu." },
  { id: "apagar", icon: "close", name: "Apagar o que não é preciso", tile: "Dados que não fazem mais falta para o serviço." },
  { id: "levar", icon: "arrow", name: "Levar para outro serviço", tile: "Seus dados em um formato que outro sistema lê." },
  { id: "revisao", icon: "turn", name: "Rever uma decisão automática", tile: "Uma pessoa confere o que o sistema decidiu." },
  { id: "correcao", name: "Corrigir algo que não consigo mudar" },
];
export const PRAZO_LGPD_DIAS = 15;
/** Aplicativo mais antigo que a API ainda atende. Suba só quando uma mudança quebrar as telas antigas: elas pedem para atualizar. [EX] */
export const APLICATIVO = { minima: "0.1.0" };
