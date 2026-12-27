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
  e("Cadastro", "cadastro-aprovado", "Quando não sabemos o nome", {}, "sem nome"),
  e("Cadastro", "cadastro-aprovado", "Quando a equipe aprova a empresa", { ...loja, nome: "Ana" }, "empresa"),
  e("Cadastro", "cadastro-corrigir", "Quando a equipe pede outro arquivo", { motivoTexto: "A foto do documento saiu cortada. Envie a frente e o verso inteiros." }),
  e("Cadastro", "cadastro-recusado", "Quando a equipe não aprova", { motivoTexto: "O nome do documento não é o mesmo do cadastro." }),
  e("Cadastro", "convite-gestor", "Quando a empresa convida um gestor", { ...loja, nome: "Rui", papel: "Gerente", unidade: "Centro", dias: 7, link: "http://localhost:3010/convite?g=exemplo" }),
  e("Dinheiro", "pix-enviado", "Toda vez que o autônomo recebe", { valor: "R$ 486,00", data: "24 de dezembro", chave: "ma•••@exemplo.com" }),
  e("Dinheiro", "fatura-fechada", "No começo do mês, para o e-mail da fatura", { ...loja, mes: "novembro", total: "R$ 8.420,00", vencimento: "28 de dezembro", faturas: [] }),
  e("Dinheiro", "fatura-fechada", "Quando os créditos cobrem a fatura toda", { ...loja, mes: "novembro" }, "nada a pagar"),
  e("Dinheiro", "fatura-lembrete", "No dia do vencimento", { ...loja, cenaFase: "fatura", titulo: "Sua fatura vence hoje", hoje: true, mes: "Novembro", total: "R$ 8.420,00", vencimento: "28 de dezembro" }, "hoje"),
  e("Dinheiro", "fatura-lembrete", "Alguns dias antes de vencer", { ...loja, cenaFase: "fatura", titulo: "Fatura perto de vencer", perto: true, mes: "Novembro", total: "R$ 8.420,00", vencimento: "28 de dezembro" }, "perto"),
  e("Dinheiro", "fatura-lembrete", "Depois do vencimento", { ...loja, cenaFase: "ajuste", titulo: "Fatura vencida", venceu: true, mes: "Novembro", total: "R$ 8.420,00", vencimento: "28 de dezembro" }, "vencida"),
  aviso("missão cancelada", "saiu", "A loja cancelou a missão", "Operador de caixa, amanhã, 14h às 18h. Veja outras missões para o mesmo dia.", "Ver missões"),
  aviso("horas confirmadas", "encaixe", "Suas horas foram confirmadas", "Operador de caixa, 23 de dezembro, 14h às 18h. O valor entra no próximo Pix.", "Ver ganhos"),
  aviso("antecipação paga", "passa", "Sua antecipação foi paga", "O Pix já saiu.", "Ver ganhos"),
  aviso("Pix devolvido", "ajuste", "O Pix voltou", "Confira a sua chave Pix em Ganhos. O valor não se perdeu.", "Conferir a chave"),
  aviso("suspensão por falta", "ajuste", "Suas reservas estão suspensas", "Operador de caixa, Hoje, 14h às 18h. Você faltou à missão. Você volta a reservar em 25/12, às 14h.", "Ver a suspensão"),
  aviso("suspensão por não confirmar", "ajuste", "Suas reservas estão suspensas", "Operador de caixa, Hoje, 14h às 18h. Faltou confirmar a presença. Não conta como falta. Você volta a reservar em 25/12, às 12h.", "Ver a suspensão"),
  aviso("recarga confirmada", "passa", "Saldo adicionado", "A recarga foi confirmada e já pode ser usada.", "Ver saldo", "empresa"),
  aviso("recarga recusada", "ajuste", "A recarga não foi confirmada", "Não achamos o pagamento. Confira e fale com o suporte.", "Ver saldo", "empresa"),
  aviso("saldo baixo", "ajuste", "Saldo baixo", "Unidade Centro. Recarregue para continuar publicando.", "Recarregar", "empresa"),
  aviso("lugar vazio", "convite", "Ainda falta gente", "Operador de caixa, Centro, amanhã, 14h às 18h.", "Ver missão", "empresa"),
  e("Avisos", "avisos-juntos", "Quando vários avisos saem de uma vez", { quantos: 4, primeiro: "A loja confirmou suas horas.", lista: [
    { titulo: "Suas horas foram confirmadas", texto: "Operador de caixa, 23 de dezembro, 14h às 18h." }, { titulo: "A loja informou outro horário", texto: "Reposição, 22 de dezembro. Veja e responda." },
    { titulo: "Missão perto de você", texto: "Empacotador, amanhã, 9h às 13h." }, { titulo: "Seu documento foi aprovado", texto: "Você não precisa fazer mais nada." }] }),
  e("Conta", "conta-desativada", "Quando a equipe desativa a conta"),
  e("Conta", "conta-desativada", "Quando a equipe desativa a conta", loja, "empresa"),
  e("Conta", "revisao-respondida", "Quando a equipe responde o pedido de revisão"),
  e("Conta", "conta-voltou", "Quando a equipe reativa a conta"),
  e("Conta", "conta-voltou-bloqueada", "Quando a equipe reativa uma empresa que estava bloqueada", loja),
  e("Conta", "conta-inativada", "Quando alguém suspenso pede para excluir a conta", { ate: "15 de janeiro", turmas: "Caixa na prática" }),
  e("Conta", "conta-inativada", "Quando a exclusão espera a equipe concluir uma análise", {}, "sem data"),
  e("Conta", "conta-exclusao-segue", "Quando a análise termina e a exclusão continua"),
  e("Conta", "conta-excluida", "Quando os dados são apagados"),
  e("Equipe", "acesso-equipe", "Quando um dono dá acesso ao painel", { area: "equipe" }),
  e("Equipe", "aviso-do-dono", "Quando alguém mexe nas credenciais do gateway ou o certificado vai vencer", { area: "equipe", titulo: "O certificado da Efí vence em 30 dias", texto: "Envie um novo certificado no painel antes de 24 de janeiro." }),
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
