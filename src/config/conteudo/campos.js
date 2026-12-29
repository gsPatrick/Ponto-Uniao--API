/**
 * O que é cada campo que a equipe troca: a tela do painel se monta por aqui, em GET /v1/equipe/conteudos/campos.
 *   campo     caminho dentro do valor. `*` é cada item da lista, ou cada área
 *   tipo      linha, texto, numero, simNao, escolha, whatsapp, telefone, email, cnpj, endereco-web, imagem (o código do arquivo enviado antes)
 *   chaves    "todos" ou "empresa", ou a lista: as {chaves} que cabem no texto
 *   pede      as {chaves} que não podem sair do texto
 *   vazio     o que acontece sem ele
 *   onde      onde aparece (LUGARES). O teste troca o campo e procura o texto novo em cada um: lugar que não mostra reprova
 *   celular   vai para a tela bloqueada: sem valor, documento nem código
 *   neutro    quem está em verificação lê: sem acusação
 *   livre     aceita qualquer porcentagem: ninguém confunde com a taxa da empresa
 */
import { CAMPOS_COMUNIDADE } from "./campos-comunidade.js";
import { CAMPOS_AVISO } from "./avisos.js";
import { EXIGENCIA } from "./documentos.js";
import { SUBJECTS } from "./dicas.js";
import { CAMPOS_EMAIL } from "./emails.js";
import { FAIXA_DO_LIMITE } from "./listas.js";
import { SOBRE_PAPEIS } from "./papeis.js";

/** fonte: por onde o texto chega. É o que o teste abre. */
export const LUGARES = {
  "autonomo.comunidade-aberta": { nome: "Comunidade, entre as pessoas", fonte: "config" },
  "site.rodape": { nome: "Rodapé do site", fonte: "config" }, "site.duvidas": { nome: "Dúvidas do site", fonte: "config" }, "site.legais": { nome: "Termos e privacidade", fonte: "config" },
  entrar: { nome: "Entrada", fonte: "config" },
  "autonomo.ajuda": { nome: "Ajuda do autônomo", fonte: "config" }, "empresa.ajuda": { nome: "Ajuda da empresa", fonte: "config" }, "autonomo.inicio": { nome: "Início do autônomo", fonte: "config" },
  "autonomo.aprender": { nome: "Cursos", fonte: "cursos" }, "autonomo.aula": { nome: "Aula do curso", fonte: "aula" }, "autonomo.comunidade": { nome: "Comunidade", fonte: "dicas" }, "autonomo.vida": { nome: "Texto do dia", fonte: "config" },
  "autonomo.seguro": { nome: "Seguro", fonte: "seguro" }, "autonomo.camiseta": { nome: "Camiseta", fonte: "config" }, "app.novidades": { nome: "Novidades do aplicativo", fonte: "config" },
  "app.dados": { nome: "Documentos e dados", fonte: "config" }, "app.aceite": { nome: "Pedido de novo aceite", fonte: "config" }, "empresa.papeis": { nome: "Faturas, planilhas e gastos da empresa", fonte: "config" }, "autonomo.papeis": { nome: "Comprovantes, extrato e informe do trabalhador", fonte: "config" }, "aviso.modelos": { nome: "O aviso deste nome, no sino, no celular e no e-mail", fonte: "avisos" }, "email.modelos": { nome: "O e-mail deste nome", fonte: "emails" }, email: { nome: "Todo e-mail enviado", fonte: "email" },
};
Object.assign(LUGARES, {
  "autonomo.relato": { nome: "Relato de acidente", fonte: "config" },
  "autonomo.suspensao": { nome: "Reservas pausadas", fonte: "config" }, "autonomo.avaliacoes": { nome: "Avaliações do autônomo", fonte: "config" }, "empresa.avaliacoes": { nome: "Avaliações da empresa", fonte: "config" },
  "autonomo.perfil": { nome: "Perfil e cadastro do autônomo", fonte: "config" }, "empresa.dados": { nome: "Dados e cadastro da empresa", fonte: "config" }, "autonomo.missao": { nome: "Missão do autônomo", fonte: "config" }, "autonomo.ganhos": { nome: "Ganhos e gastos", fonte: "config" }, "empresa.faturas": { nome: "Faturas da empresa", fonte: "config" }, "empresa.publicar": { nome: "Publicar missão", fonte: "config" }, "empresa.missao": { nome: "Missão da empresa", fonte: "config" }, "empresa.bloqueada": { nome: "Conta da empresa bloqueada", fonte: "config" }, "equipe.motivos": { nome: "Motivos prontos da equipe", fonte: "motivos" }, "equipe.recusas": { nome: "Resposta da equipe a um documento", fonte: "recusas" },
});
export const GRUPOS_CONTEUDO = { contatos: "Contatos", empresa: "Empresa responsável", ajuda: "Ajuda e dúvidas", aplicativo: "Aplicativo", legal: "Textos legais", email: "E-mails", avisos: "Avisos", listas: "Listas e limites" };
export const NOMES_CONTEUDO = {
  comunidade: ["aplicativo", "Comunidade"],
  contatos: ["contatos", "Contatos do suporte"], empresa: ["empresa", "Dados da empresa"], papeis: ["empresa", "Títulos e observações dos papéis"], privacidade: ["empresa", "Encarregado dos dados"], remetente: ["email", "Quem assina os e-mails"], emails: ["email", "Textos dos e-mails"], avisos: ["avisos", "Avisos: textos e por onde saem"],
  legal: ["legal", "Termos, privacidade e conta própria"], duvidas: ["ajuda", "Dúvidas"], assuntos: ["ajuda", "Assuntos do suporte"], emergencia: ["ajuda", "Telefones de emergência"], seguro: ["ajuda", "Seguro"],
  cursos: ["aplicativo", "Cursos"], dicas: ["aplicativo", "Dicas da Comunidade"], frases: ["aplicativo", "Frases do dia"], versiculos: ["aplicativo", "Versículos"], novidades: ["aplicativo", "Novidades"], camiseta: ["aplicativo", "Camiseta"],
  motivos: ["listas", "Motivos que a pessoa escolhe"], opcoes: ["listas", "Opções do perfil e da empresa"], documentos: ["listas", "Documentos"], recusas: ["listas", "Motivos de recusa de documento"], motivosDaEquipe: ["listas", "Motivos de não aprovar, bloquear e desativar"], lgpd: ["listas", "Pedidos sobre os dados"], situacoes: ["listas", "Nomes das situações de um pedido"], bloqueio: ["aplicativo", "Conta da empresa bloqueada"], limites: ["listas", "Tamanho dos textos"],
};
/** Trocar um destes pede a senha: com um WhatsApp trocado, o golpista fala com todos os clientes; com uma observação na fatura, manda pagar em outra conta. */
export const PEDEM_SENHA = ["contatos", "empresa", "papeis", "privacidade", "remetente"];
export const REDES = { instagram: ["instagram.com"], facebook: ["facebook.com"], linkedin: ["linkedin.com"], youtube: ["youtube.com"], tiktok: ["tiktok.com"], x: ["x.com"] };

const c = (campo, nome, tipo, max, extra) => ({ campo, nome, tipo, max, ...extra });
const PAPEL_DOS_DOIS = ["empresa.papeis", "autonomo.papeis"];
const AJUDAS = ["autonomo.ajuda", "empresa.ajuda"], SOME = "A linha some.";
const duvida = (parte, nome, chaves) => [c(`${parte}.*.q`, `${nome}: pergunta`, "linha", 160, { obrigatorio: true, chaves, onde: ["site.duvidas"] }), c(`${parte}.*.a`, `${nome}: resposta`, "texto", 600, { obrigatorio: true, chaves, onde: ["site.duvidas"] })];
const cheio = (onde, extra) => ({ obrigatorio: true, onde, ...extra });
/** Nome e ligado de cada item de uma lista. Item não sai: desliga. */
const lista = (parte, nome, onde, extra = [], uso) => [c(`${parte}.*.nome`, `${nome}: nome`, "linha", 60, cheio(onde, { neutro: parte !== "itens" })), uso ?? c(`${parte}.*.ligado`, `${nome}: ligado`, "simNao", null, { ajuda: "Desligado, some da escolha. Quem já usou continua com ele.", onde }), ...extra];
const documento = (area, nome) => lista(area, nome, ["app.dados"], [
  c(`${area}.*.ajuda`, `${nome}: ajuda curta`, "linha", 160, cheio(["app.dados"], { neutro: true })), c(`${area}.*.texto`, `${nome}: como enviar`, "texto", 400, cheio(["app.dados"], { neutro: true })),
  c(`${area}.*.tipo`, `${nome}: tipo`, "linha", 60, cheio(["app.dados"], { neutro: true })), c(`${area}.*.soFoto`, `${nome}: só foto`, "simNao", null, { ajuda: "Desligado, também aceita PDF.", onde: ["app.dados"] })],
  c(`${area}.*.uso`, `${nome}: exigência`, "escolha", 10, cheio(["app.dados"], { opcoes: Object.keys(EXIGENCIA), ajuda: "Vale para quem começar o cadastro depois. Quem já foi aprovado não muda." })));
const ONDE_LIMITE = { justificativa: "autonomo.suspensao", contestacaoDaNota: "autonomo.avaliacoes", pedidoDosDados: "app.dados", acertoDeHoras: "autonomo.missao", entradaNegada: "autonomo.missao", contestacaoDoGanho: "autonomo.ganhos", contestacaoDaFatura: "empresa.faturas", mensagemDoSuporte: "autonomo.ajuda", apresentacao: "autonomo.perfil", experiencias: "autonomo.perfil", relatoDeAcidente: "autonomo.relato", prazoDosDados: "app.dados" };
export const CAMPOS = {
  contatos: [
    c("whatsapp", "WhatsApp do suporte", "whatsapp", 20, { ajuda: "Com DDD. Vai também no rodapé dos e-mails.", vazio: "O botão some, e a pessoa escreve pelo aplicativo.", onde: ["site.rodape", "site.legais", "entrar", ...AJUDAS] }),
    c("whatsappMensagem", "Mensagem que já vem escrita", "linha", 200, { vazio: "A conversa abre sem mensagem.", onde: ["entrar", ...AJUDAS] }),
    c("telefone", "Telefone", "telefone", 20, { ajuda: "Com DDD, ou 0800.", vazio: SOME, onde: ["site.rodape", "site.legais", ...AJUDAS] }),
    c("email", "E-mail do suporte", "email", 80, { vazio: SOME, onde: ["site.rodape", "site.legais", "email", ...AJUDAS] }),
    c("horario", "Horário de atendimento", "linha", 200, { ajuda: "Como: de segunda a sexta, das 9h às 18h.", vazio: SOME, onde: ["site.rodape", "email", ...AJUDAS] }),
    c("endereco", "Endereço de atendimento", "linha", 200, { vazio: SOME, onde: ["site.rodape"] }),
    c("redes.*.rede", "Rede social", "escolha", 20, { opcoes: Object.keys(REDES), onde: ["site.rodape"] }), c("redes.*.url", "Endereço na rede", "endereco-web", 200, { ajuda: "Começa com https://", vazio: "A rede não aparece.", onde: ["site.rodape"] }),
  ],
  empresa: [
    c("razao", "Razão social", "linha", 200, { ajuda: "Vai também no topo dos papéis novos.", novoAceite: true, vazio: "Os termos continuam como minuta.", onde: ["site.legais", ...PAPEL_DOS_DOIS] }), c("cnpj", "CNPJ", "cnpj", 18, { novoAceite: true, vazio: "Os termos continuam como minuta.", onde: ["site.legais", ...PAPEL_DOS_DOIS] }),
    c("endereco", "Endereço da sede", "linha", 200, { vazio: "Os termos continuam como minuta.", onde: ["site.legais", ...PAPEL_DOS_DOIS] }), c("rodape", "Frase do fim do site", "linha", 200, { vazio: SOME, onde: ["site.rodape"] }),
    c("papel", "Frase do fim dos papéis", "linha", 200, { ajuda: "Vale para os papéis novos. Os antigos ficam como estavam.", vazio: SOME, onde: PAPEL_DOS_DOIS }), c("nomeDaTaxa", "Nome da taxa", "linha", 200, { obrigatorio: true, onde: ["empresa.papeis"] }),
  ],
  papeis: Object.entries(SOBRE_PAPEIS).flatMap(([id, [nome, chave]]) => {
    const onde = id === "aceite" ? PAPEL_DOS_DOIS : [["extrato", "informe", "pix"].includes(id) ? "autonomo.papeis" : "empresa.papeis"];
    return [c(`${id}.titulo`, `${nome}: título`, "linha", 60, { obrigatorio: true, onde, ...(chave && { chaves: [chave], pede: [chave], ajuda: `Mantenha {${chave}}.` }) }), c(`${id}.observacao`, `${nome}: observação`, "texto", 300, { ajuda: "Aparece antes do fim do papel.", vazio: SOME, onde })];
  }),
  privacidade: [c("encarregado", "Nome do encarregado", "linha", 200, { vazio: "A tela diz que ainda não foi informado e mostra o botão do pedido.", onde: ["site.legais", "app.dados"] }), c("email", "E-mail do encarregado", "email", 80, { vazio: SOME, onde: ["site.legais", "app.dados"] })],
  remetente: [c("nome", "Nome de quem envia", "linha", 60, { obrigatorio: true, onde: ["email"] }), c("resposta", "E-mail que recebe as respostas", "email", 80, { vazio: "Vale o do servidor. Sem ele, o e-mail sai sem endereço de resposta.", onde: ["email"] })],
  legal: [
    c("versao", "Versão", "linha", 7, cheio(["site.legais"], { ajuda: "Maior que a de hoje, como 1.0.", novoAceite: true })), c("data", "Data", "linha", 40, cheio(["site.legais"], { novoAceite: true })),
    c("minuta", "Ainda é minuta", "simNao", null, { ajuda: "Só desliga sem partes entre [[ ]] e com razão social, CNPJ, endereço e encarregado preenchidos.", onde: ["site.legais"] }),
    c("mudancas.autonomo.*.0", "O que mudou, para o autônomo: título", "linha", 80, cheio(["app.aceite"], { chaves: "todos" })), c("mudancas.autonomo.*.1", "O que mudou, para o autônomo: texto", "texto", 300, cheio(["app.aceite"], { chaves: "todos" })),
    c("mudancas.empresa.*.0", "O que mudou, para a empresa: título", "linha", 80, cheio(["app.aceite"], { chaves: "empresa" })), c("mudancas.empresa.*.1", "O que mudou, para a empresa: texto", "texto", 300, cheio(["app.aceite"], { chaves: "empresa" })),
    c("textos.*.title", "Nome do texto", "linha", 80, cheio(["site.legais"], { chaves: "todos", novoAceite: true })), c("textos.*.lead", "Abertura", "texto", 3000, cheio(["site.legais"], { chaves: "todos", novoAceite: true })), c("textos.*.summary.*", "Resumo", "texto", 3000, cheio(["site.legais"], { chaves: "todos", novoAceite: true })),
    c("textos.*.sections.*.title", "Parte: título", "linha", 100, cheio(["site.legais"], { chaves: "todos", novoAceite: true })), c("textos.*.sections.*.body.*", "Parte: parágrafo ou lista", "texto", 3000, cheio(["site.legais"], { chaves: "todos", novoAceite: true })),
  ],
  duvidas: [...duvida("trabalhar", "Para trabalhar", "todos"), ...duvida("empresa", "Para empresas", "empresa")],
  assuntos: [["autonomo", "Autônomo", "autonomo.ajuda"], ["empresa", "Empresa", "empresa.ajuda"]].flatMap(([area, nome, lugar]) => [c(`${area}.suporte.*`, `${nome}: assunto do suporte`, "linha", 60, cheio([lugar])), c(`${area}.problema.*`, `${nome}: problema na missão`, "linha", 60, cheio([lugar]))]),
  emergencia: [c("*.name", "Nome", "linha", 30, cheio(["autonomo.inicio"])), c("*.text", "Quando ligar", "linha", 80, cheio(["autonomo.inicio"])), c("*.number", "Número", "numero", 11, cheio(["autonomo.inicio"], { ajuda: "Só os números do telefone." }))],
  seguro: [
    c("valendo", "O seguro está valendo", "simNao", null, { ajuda: "Ligue só com um seguro contratado.", onde: ["autonomo.seguro"] }), c("aviso", "Aviso do alto", "linha", 200, { vazio: SOME, onde: ["autonomo.seguro"] }),
    c("cobre.*", "O que cobre", "linha", 200, cheio(["autonomo.seguro"], { chaves: "todos" })), c("naoCobre.*", "O que não cobre", "linha", 200, cheio(["autonomo.seguro"])), c("passos.*", "O que fazer", "linha", 200, cheio(["autonomo.seguro"])),
    c("passoEmpresa", "O que fazer, para a empresa", "linha", 200, cheio(["empresa.ajuda"])), c("dados.*.0", "Dado do seguro: nome", "linha", 40, cheio(["autonomo.seguro"])), c("dados.*.1", "Dado do seguro: valor", "linha", 160, cheio(["autonomo.seguro"])), c("nota", "Observação do fim", "texto", 300, { vazio: SOME, onde: ["autonomo.seguro"] }),
    c("imagem", "Imagem do seguro", "imagem", null, { ajuda: "JPG, PNG ou WEBP, até 5 MB.", vazio: "A imagem some.", onde: ["autonomo.seguro"] }),
  ],
  cursos: [c("*.name", "Nome do curso", "linha", 60, cheio(["autonomo.aprender"])), c("*.minutes", "Minutos", "numero", 120, cheio(["autonomo.aprender"])), c("*.points.*", "Lição", "texto", 300, cheio(["autonomo.aprender"])),
    c("*.lessons.*.title", "Nome da aula", "linha", 80, cheio(["autonomo.aprender"])),
    c("*.lessons.*.text", "Texto da aula", "texto", 8000, { vazio: SOME, onde: ["autonomo.aula"] }), c("*.lessons.*.name", "Nome do arquivo", "linha", 120, { vazio: SOME, onde: ["autonomo.aula"] })],
  dicas: [c("*.about", "Assunto", "escolha", 20, cheio(["autonomo.comunidade"], { opcoes: SUBJECTS.map(([id]) => id).filter((id) => id !== "todas") })), c("*.title", "Título", "linha", 60, cheio(["autonomo.comunidade"])), c("*.text", "Dica", "texto", 280, cheio(["autonomo.comunidade"]))],
  frases: [c("*.text", "Frase", "texto", 280, cheio(["autonomo.vida"]))],
  versiculos: [c("*.ref", "Referência", "linha", 60, cheio(["autonomo.vida"])), c("*.text", "Versículo", "texto", 400, cheio(["autonomo.vida"]))],
  novidades: [c("versao", "Versão do aplicativo", "linha", 12, cheio(["app.novidades"])), c("autonomo.*", "Novidade do autônomo", "linha", 160, cheio(["app.novidades"])), c("empresa.*", "Novidade da empresa", "linha", 160, cheio(["app.novidades"]))],
  camiseta: [c("local", "Onde retirar", "linha", 200, cheio(["autonomo.camiseta"])), c("etapas.*.*.1", "Nome da etapa", "linha", 40, cheio(["autonomo.camiseta"])), c("etapas.*.*.2", "Texto da etapa", "linha", 100, cheio(["autonomo.camiseta"])),
    c("tamanhos.*.nome", "Tamanho", "linha", 60, cheio(["autonomo.camiseta"], { neutro: true })), c("tamanhos.*.ligado", "Tamanho: ligado", "simNao", null, { ajuda: "Desligado, some da escolha. Quem já pediu continua com o tamanho.", onde: ["autonomo.camiseta"] })],
  emails: CAMPOS_EMAIL,
  avisos: CAMPOS_AVISO,
  comunidade: CAMPOS_COMUNIDADE,
  bloqueio: [
    c("divida", "Bloqueio por fatura vencida", "texto", 200, cheio(["empresa.bloqueada"], { neutro: true, ajuda: "Quem lê volta a publicar ao pagar." })),
    c("equipe", "Bloqueio feito pela equipe", "texto", 200, cheio(["empresa.bloqueada"], { neutro: true, chaves: ["motivo"], ajuda: "{motivo} é a frase abaixo. Sem ele, a empresa não lê o porquê." })),
    c("motivo", "Frase do motivo", "linha", 60, cheio(["empresa.bloqueada"], { neutro: true, chaves: ["texto"], pede: ["texto"], ajuda: "{texto} é o que a equipe escreveu ao bloquear." })),
    c("vencida", "Bloqueada pela equipe e com fatura vencida", "texto", 120, cheio(["empresa.bloqueada"], { neutro: true, ajuda: "Vai depois do texto. Não prometa que pagar libera." })),
  ],
  situacoes: Object.entries({ enviado: "Pedido enviado", atendimento: "Pedido em atendimento", respondido: "Pedido respondido", encerrado: "Pedido encerrado" }).map(([id, nome]) => c(id, nome, "linha", 40, cheio(AJUDAS, { neutro: true }))),
  motivos: [...lista("acertoDeHoras", "Motivo do acerto de horas", ["autonomo.missao"]), ...lista("entradaNegada", "Motivo da entrada negada", ["autonomo.missao"]), ...lista("ganho", "Autônomo contesta um valor", ["autonomo.ganhos"]), ...lista("fatura", "Empresa contesta a fatura", ["empresa.faturas"]),
    ...lista("falta", "Motivo da falta", ["autonomo.suspensao"]), ...lista("nota", "Autônomo contesta a nota", ["autonomo.avaliacoes"]), ...lista("notaDaLoja", "Empresa contesta a nota", ["empresa.avaliacoes"]), ...lista("cancelamento", "Motivo de a empresa cancelar a missão", ["empresa.missao"])],
  opcoes: [...lista("gastos", "Tipo de gasto", ["autonomo.ganhos"]), ...lista("oferece", "O que a loja oferece", ["autonomo.missao", "empresa.publicar"]),
    ...lista("lembretes", "Aviso de toda missão", ["autonomo.missao", "empresa.publicar"]), ...lista("segmentos", "Tipo de negócio", ["empresa.dados"]), ...lista("transporte", "Como a pessoa vai", ["autonomo.perfil"]), ...lista("experiencias", "Experiência", ["autonomo.perfil"])],
  documentos: [...documento("autonomo", "Documento do autônomo"), ...documento("empresa", "Documento da empresa")],
  recusas: lista("itens", "Motivo da recusa", ["equipe.recusas"], [
    c("itens.*.grupo", "Tipo da recusa", "escolha", 10, cheio(["equipe.recusas"], { opcoes: ["envio", "fraude"], ajuda: "envio: o arquivo não serviu. fraude: abre um alerta. Depois de criado, não muda." })), c("itens.*.texto", "O que a pessoa lê", "texto", 300, cheio(["equipe.recusas"], { neutro: true }))]),
  // A decisão pede motivo de 10 letras, e o nome vai como motivo.
  motivosDaEquipe: [...lista("cadastro", "Motivo de não aprovar o cadastro", ["equipe.motivos"]), ...lista("desativarAutonomo", "Motivo de desativar um autônomo", ["equipe.motivos"]),
    ...lista("desativarEmpresa", "Motivo de desativar uma empresa", ["equipe.motivos"]), ...lista("bloquearEmpresa", "Motivo de bloquear uma empresa", ["equipe.motivos"])].map((x) => (x.tipo === "linha" ? { ...x, min: 10 } : x)),
  lgpd: lista("pedidos", "Pedido", ["app.dados"], [c("pedidos.*.texto", "Frase do cartão", "linha", 160, { vazio: "O pedido aparece só na folha.", neutro: true, onde: ["app.dados"] })]),
  limites: Object.entries(FAIXA_DO_LIMITE).map(([id, [nome, , min, max]]) => c(id, nome, "numero", max, { min, obrigatorio: true, ajuda: `De ${min} a ${max}.`, onde: [ONDE_LIMITE[id]] })),
};
const PADRAO = { ajuda: "", obrigatorio: false, novoAceite: false, pede: [], vazio: "", onde: [] };
/** Como a rota entrega: cada campo já diz a chave, o grupo e se pede senha. */
export const descreverCampos = () => Object.entries(CAMPOS).flatMap(([chave, campos]) => campos.map((x) => ({ ...PADRAO, chave, grupo: GRUPOS_CONTEUDO[NOMES_CONTEUDO[chave][0]], ...x, chaves: x.chaves ?? "", pedeSenha: PEDEM_SENHA.includes(chave), onde: x.onde.map((id) => ({ id, nome: LUGARES[id].nome })) })));
const vale = (campo, caminho) => { const [a, b] = [campo.split("."), caminho.split(".")]; return a.length <= b.length && a.every((p, i) => p === "*" || p === b[i]) && (a.length === b.length || a.at(-1) === "*"); };
/** O campo que descreve aquele caminho: "trabalhar.0.a" → trabalhar.*.a. */
export const campoDe = (chave, caminho) => (CAMPOS[chave] ?? []).find((x) => x.campo === caminho || vale(x.campo, caminho));
