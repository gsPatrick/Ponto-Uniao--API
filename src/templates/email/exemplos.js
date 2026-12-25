/** Dados inventados, só para ver e testar os e-mails. `quando` diz em que momento cada um sai. */
const LONGO = "Supermercados Reunidos Irmãos Albuquerque de Vasconcellos Comércio de Alimentos e Bebidas Ltda.";
const conta = { nome: "Marina" }, loja = { area: "empresa", empresa: "Mercado Modelo" };
const e = (grupo, modelo, quando, dados = {}, extra = "") => ({ grupo, modelo, quando, dados, extra });
const aviso = (extra, cenaAviso, titulo, texto, botao, area = "autonomo") => e("Avisos", "aviso", "Quando os avisos por e-mail estão ligados", { area, cenaAviso, titulo, texto, botao, link: `http://localhost:3010/${area}/missoes` }, extra);
const codigo = { codigo: "482913", minutos: 10 };
export const EXEMPLOS_EMAIL = [
  e("Acesso", "codigo-cadastro", "Ao criar a conta", codigo),
  e("Acesso", "codigo-entrar", "Ao entrar com as duas etapas ligadas", codigo),
  e("Acesso", "codigo-senha", "Ao tocar em Esqueci a senha", codigo),
  e("Acesso", "codigo-contato", "Ao trocar o e-mail ou o celular", codigo),
  e("Acesso", "novo-acesso", "Toda vez que alguém entra na conta", { aparelho: "iPhone, Safari", quando: "24 de dezembro, 14h32" }),
  e("Acesso", "rosto-ou-digital", "Ao ligar a entrada com rosto ou digital", { aparelho: "iPhone da Marina" }),
  e("Acesso", "senha-mudou", "Depois que a senha é trocada"),
  e("Acesso", "email-mudou", "Vai para o endereço antigo, quando o e-mail é trocado"),
  e("Acesso", "chave-pix-mudou", "Quando a chave Pix é trocada", { chave: "ma•••@exemplo.com" }),
  e("Cadastro", "cadastro-aprovado", "Quando a equipe aprova o autônomo", conta, "autônomo"),
  e("Cadastro", "cadastro-aprovado", "Quando a equipe aprova a empresa", { ...loja, nome: "Ana" }, "empresa"),
  e("Cadastro", "cadastro-corrigir", "Quando a equipe pede outro arquivo", { motivoTexto: "A foto do documento saiu cortada. Envie a frente e o verso inteiros." }),
  e("Cadastro", "cadastro-recusado", "Quando a equipe não aprova", { motivoTexto: "O nome do documento não é o mesmo do cadastro." }),
  e("Cadastro", "convite-gestor", "Quando a empresa convida um gestor", { ...loja, nome: "Rui", papel: "Gerente", unidade: "Centro", dias: 7, link: "http://localhost:3010/convite?g=exemplo" }),
  e("Dinheiro", "pix-enviado", "Toda vez que o autônomo recebe", { valor: "R$ 486,00", data: "24 de dezembro", chave: "ma•••@exemplo.com" }),
  e("Dinheiro", "fatura-fechada", "No começo do mês, para o e-mail da fatura", { ...loja, mes: "novembro", total: "R$ 8.420,00", vencimento: "28 de dezembro", faturas: [] }),
  e("Dinheiro", "fatura-lembrete", "Alguns dias antes de vencer", { ...loja, cenaFase: "fatura", titulo: "Fatura perto de vencer", texto: "Pague até o vencimento para continuar publicando normalmente.", mes: "Novembro", total: "R$ 8.420,00", vencida: "Vence em", vencimento: "28 de dezembro" }, "perto"),
  e("Dinheiro", "fatura-lembrete", "Depois do vencimento", { ...loja, cenaFase: "ajuste", titulo: "Fatura vencida", texto: "Pague agora para não parar de publicar missões.", mes: "Novembro", total: "R$ 8.420,00", vencida: "Venceu em", vencimento: "28 de dezembro" }, "vencida"),
  aviso("missão cancelada", "saiu", "A loja cancelou a missão", "Caixa, amanhã, 14h às 18h. Veja outras vagas para o mesmo dia.", "Ver vagas"),
  aviso("horas confirmadas", "encaixe", "Suas horas foram confirmadas", "Caixa, 23 de dezembro, 14h às 18h. O valor entra no próximo Pix.", "Ver ganhos"),
  aviso("lugar vazio", "convite", "Ainda falta gente", "Caixa, Centro, amanhã, 14h às 18h.", "Ver missão", "empresa"),
  e("Avisos", "avisos-juntos", "Quando vários avisos saem de uma vez", { quantos: 4, primeiro: "A loja confirmou suas horas.", lista: [
    { titulo: "Suas horas foram confirmadas", texto: "Caixa, 23 de dezembro, 14h às 18h." }, { titulo: "A loja informou outro horário", texto: "Reposição, 22 de dezembro. Veja e responda." },
    { titulo: "Vaga perto de você", texto: "Empacotador, amanhã, 9h às 13h." }, { titulo: "Seu documento foi aprovado", texto: "Você não precisa fazer mais nada." }] }),
  e("Conta", "conta-desativada", "Quando a equipe desativa a conta"),
  e("Conta", "revisao-respondida", "Quando a equipe responde o pedido de revisão"),
  e("Conta", "conta-voltou", "Quando a equipe reativa a conta"),
  e("Conta", "conta-inativada", "Quando alguém suspenso pede para excluir a conta", { ate: "15 de janeiro" }),
  e("Conta", "conta-exclusao-segue", "Quando a análise termina e a exclusão continua"),
  e("Conta", "conta-excluida", "Quando os dados são apagados"),
  e("Conta", "empresa-encerrada", "Quando a empresa termina de encerrar", loja),
];
const NOME = "Maximiliano Bartolomeu Wolfeschlegelsteinhausenbergerdorff";
export const EXTREMOS_EMAIL = [
  e("Extremos", "convite-gestor", "Nomes enormes", { area: "empresa", empresa: LONGO, nome: NOME, papel: "Responsável", unidade: "Unidade Jardim das Laranjeiras do Norte Paulista", dias: 7, link: "http://localhost:3010/convite?g=x" }),
  e("Extremos", "fatura-fechada", "40 unidades e milhões", { area: "empresa", empresa: LONGO, mes: "novembro", total: "R$ 12.845.900,00", vencimento: "28 de dezembro", faturas: Array.from({ length: 40 }, (_, i) => ({ unidade: `Unidade ${i + 1}, Jardim das Laranjeiras do Norte`, valor: "R$ 321.147,50" })) }),
  e("Extremos", "pix-enviado", "Valor e chave longos", { valor: "R$ 128.459,90", data: "24 de dezembro", chave: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" }),
  e("Extremos", "cadastro-corrigir", "Motivo longo", { motivoTexto: "A foto saiu escura e cortada. ".repeat(14).trim() }),
  e("Extremos", "cadastro-aprovado", "Sem nome", {}),
  e("Extremos", "novo-acesso", "Sem saber o aparelho", { quando: "24 de dezembro, 14h32" }),
  e("Extremos", "conta-inativada", "Sem data", {}),
];
