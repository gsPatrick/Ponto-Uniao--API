/** Quem é o Ponto União e como falar com ele. Tudo começa vazio e o Admin preenche: vazio esconde o botão ou a linha, e nunca mostra exemplo. */
export const CONTATOS = { whatsapp: "", whatsappMensagem: "Oi! Preciso de ajuda com o Ponto União.", telefone: "", email: "", horario: "", endereco: "", redes: [] };
/** `rodape`: fim do site. `papel`: fim dos PDFs. O crédito de quem desenvolveu fica no código do site, por decisão do dono. */
export const EMPRESA = { razao: "", cnpj: "", endereco: "", rodape: "Quem trabalha pelo Ponto União atua por conta própria.", papel: "Este documento não é nota fiscal.", nomeDaTaxa: "Taxa do Ponto União" };
export const PRIVACIDADE = { encarregado: "", email: "" };
/** Só da equipe: não sai em GET /v1/config. `resposta` vazia usa EMAIL_RESPOSTA, do .env. */
export const REMETENTE = { nome: "Ponto União", resposta: "" };
