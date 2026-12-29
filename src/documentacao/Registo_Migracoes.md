# Registo de migrações

| Migração | O que faz |
|---|---|
| `001-acesso-e-cadastro` | Contas, sessões, códigos, aceites, cadastros, arquivos, autônomos, empresas, unidades, gestores, limites de tentativa, chaves de repetição e auditoria |
| `002-missoes` | Missões, participações e histórico, suspensões, favoritos, bloqueios, listas, modelos e cursos feitos |
| `003-dinheiro` | Faturas, cobranças, saldo (só acrescenta, nunca muda), repasses, ganhos, retenções, gastos e contestações |
| `004-avisos` | Eventos, lidos, aparelhos que recebem avisos, entregas e tarefas automáticas |
| `005-apoio` | Suporte, documentos, camisetas, Comunidade, nota do aplicativo e conteúdo |
| `006-chaves-acesso` | Chaves públicas do Face ID e da digital, e as perguntas de uso único |
| `007-indices` | Uma contestação aberta por nota e busca rápida de logos |
| `008-aviso-por-destino` | A chave que impede aviso repetido vale por destinatário |
| `009-posicao-e-encerramento` | Posição de cada CEP, CEP do autônomo, exclusão pedida por quem está suspenso, encerramento da empresa e devolução de saldo |
| `010-emails` | Fila dos e-mails, com o conteúdo cifrado |
| `011-motivos-do-cadastro` | Motivo de cada arquivo ou etapa que a equipe mandou corrigir no cadastro |
| `012-justificativa-recusada` | A justificativa de falta que a equipe não aceitou, com o motivo |
| `013-respostas-da-equipe` | Camiseta recusada pela equipe e o motivo; motivo da dica recusada |
| `015-cobranca-informada` | Quem disse que já pagou o boleto, enquanto o banco não confirma |
| `023-carteira-de-trabalho` | Carteira de trabalho em PDF, com as funções pedidas e a resposta; de onde veio cada função liberada |
| `022-suspensao-em-horas` | Início e fim exatos da suspensão e o motivo: falta ou presença não confirmada |
| `024-taxa-da-missao` | A porcentagem do Ponto União que valia quando a missão foi publicada |
| `025-recarga-manual` | Recarga conferida pela equipe (recusada, motivo, valor que chegou, quem conferiu), os dados para pagar que valiam no pedido e o ajuste de saldo |
| `029-regras-versionadas` | `regras_versoes`, que só cresce (gatilho no banco); a versão das regras em missões, participações, suspensões, ganhos, repasses e cobranças; o dia previsto do repasse em cada ganho. Traz de `conteudos` e da auditoria as trocas já feitas. Desfazer devolve o valor atual a `conteudos`, mas perde o histórico |
| `035-origem-do-bloqueio` | Quem bloqueou a empresa: `divida` ou `equipe`. Nas já bloqueadas, só é `divida` com o motivo automático e sem bloqueio da equipe em vigor na auditoria; na dúvida, `equipe` |
| `037-registro-da-equipe` | Índice da auditoria por conta, para o registro do painel não ler a tabela inteira |
| `036-documento-anterior` | O que valia antes da troca de um documento, guardado até a equipe decidir |
| `041-anexos-do-suporte` | Anexos das conversas do suporte, o tipo de cada mensagem, a situação `recebendo` e a lista do que ainda precisa sair do armazenamento. Desfazer apaga os anexos |
| `055-bloqueio-guardado` | O motivo do bloqueio, guardado enquanto a empresa está desativada, para voltar ao reativar. Recupera da auditoria o das já desativadas. Desfazer perde o que estava guardado; refazer recupera da auditoria |
| `056-dois-arquivos-do-documento` | Documento e carteira aceitam mais de um arquivo pronto, para o aprovado conviver com o que chegou. Desfazer apaga os guardados para comparar |
| `076-documento-aprovado-em` | O dia da aprovação de cada documento, para ele voltar a valer com a data certa se a troca for recusada por erro de envio |
| `034-hora-da-falta` | Quando a falta foi marcada, de onde corre o prazo para a loja desfazer. As antigas recebem a hora do histórico |
| `033-turmas-e-verificacao` | Turmas presenciais e inscrições, alertas da equipe, o código da recusa da carteira e de qual turma veio o curso. Traz as turmas de `presenciais`, que ficam sem data até a equipe marcar. Desfazer devolve o texto a `conteudos` |
| `053-saida-da-turma` | Por que a pessoa saiu da turma: ela mesma, conta desativada ou exclusão |
| `039-versao-de-agora-em-turmas-e-alertas` | O valor padrão de `regra_versao` em turmas, inscrições e alertas passa a ser a versão de agora, e não a 1 |
| `096-alerta-de-empresa` | O alerta também aceita empresa, e a trava vale para ela inteira. Desfazer apaga os alertas de empresa; a auditoria fica |
| `097-vinculo-do-gestor` | O vínculo de cada gestor: sócio, procurador, convidado ou vazio, quando não dá para saber quem abriu a conta. Vem de `empresas.procuracao` e do cadastro. Desfazer apaga a coluna, e o que a equipe corrigiu |
| `099-versao-da-fatura` | A versão das regras em cada fatura: vencimento e dias até bloquear são os de quando ela fechou |
| `100-troca-da-chave-pix` | A última troca da chave Pix em `autonomos`: quando, quem trocou e a chave de antes, escondida. Vem da auditoria. Desfazer apaga as colunas; a auditoria fica |
| `111-registros-de-acesso` | IP, entrada e último uso de quem excluiu a conta, por 6 meses, sem dizer de quem. Desfazer apaga os registros guardados |
| `110-repasses-por-conta` | Índice de `repasses` por pessoa e dia: cada abertura do aplicativo percorria a tabela inteira |
| `101-conteudos-versoes` | `conteudos_versoes`, que só cresce (gatilho no banco), com os valores iniciais copiados em `101-conteudos-versoes.json`. Traz de `conteudos` e da auditoria o que a equipe já tinha trocado. `whatsapp` vira `contatos` e `localCamiseta` vira `camiseta`. `conteudos` fica guardada, sem uso. Desfazer devolve a ela o que está valendo. A chave `sitemeta` foi aposentada em 25/12/2026: fica no banco e o código não a lê |
| `102-versao-do-conteudo` | `conteudo_versao` em aceites, faturas, repasses, cobranças, missões, documentos, e-mails e pedidos. O que já existe recebe a versão do dia em que nasceu. Não toca em `movimentos` |
| `120-dono-da-equipe` | Quem é dono na equipe (`contas.dono_equipe`). O banco não deixa ficar sem nenhum depois do primeiro. Desfazer apaga quem era dono |
| `121-credenciais-do-gateway` | As credenciais da Efí, cifradas. O que foi gravado não muda, só é apagado ao desligar. Desfazer apaga todas |
| `122-modo-nos-registros` | O modo e o provedor em cada recarga, Pix, missão, ganho e linha do saldo. O que já existia fica `manual` |
| `123-saldo-e-pix-por-modo` | O saldo em duas partes, e um Pix só junta ganhos do mesmo modo |
| `125-avisos-do-gateway` | Os avisos da Efí que esperam tratamento (`avisos_gateway`) |
| `126-saida-do-gateway` | Por que cada Pix espera, e se a saída está parada |
| `127-virada-e-comissao` | Pareceres, comissão da semana, passagem do saldo antigo e conferência diária. Uma comissão por semana, garantida pelo banco. Desfazer falha se já houver passagem, para não perder o livro |
| `112-valor-base-da-missao` | O valor da hora antes do adicional, que a empresa pode ter escolhido. Nas antigas fica vazio: elas usaram a tabela da versão delas |
| `113-regras-e-modulos` | `conquistas_ganhas`: quem já tinha a conquista quando a meta subiu. `guarda_meses` em `registros_acesso`: o prazo do dia da exclusão, nunca menos de 6. Desfazer apaga os dois |
| `104-textos-dos-emails` | Os textos dos e-mails, na chave `emails` de `conteudos_versoes`, copiados em `104-textos-dos-emails.json`, e `conteudo_versao` em `entregas`. Desfazer tira só a coluna: versão de conteúdo não some |
| `105-textos-dos-avisos` | Os textos e os canais dos avisos, na chave `avisos` de `conteudos_versoes`, copiados em `105-textos-dos-avisos.json`. Em `eventos`: `modelo`, `conteudo_versao` e `no_sino`. Desfazer tira só as colunas |
| `108-papeis` | A chave `papeis` em `conteudos_versoes`: título e observação de cada papel. Em `faturas`, `pagador`: nome, razão social, CNPJ, pedido e unidades do dia em que a fatura fechou. As antigas ficam com os dados de hoje. Desfazer tira só a coluna |
| `107-listas` | As listas do painel (`motivos`, `opcoes`, `documentos`, `recusas`, `lgpd`, `limites`) e os avisos de documento, fatura e bloqueio, copiados em `107-listas.json`. `conteudo_versao` em `alertas` e `carteiras`. Desfazer tira só as colunas |
| `130-comunidade` | A Comunidade das pessoas: `comunidade_perfis`, `comunidade_itens`, `comunidade_reacoes`, `comunidade_bloqueios`, `comunidade_denuncias` e `comunidade_contestacoes`, a chave `comunidade` e os avisos `comunidade-*`, copiados em `130-comunidade.json`. Desfazer apaga o que as pessoas publicaram |
| `106-textos-do-site` | Os textos e a ordem das seções do site, na chave `site` de `conteudos_versoes`, copiados em `106-textos-do-site.json`. Aposentada em 25/12/2026: texto de página não é editável, a chave fica no banco e o código não a lê |
| `109-listas-e-exigencia` | O resto das listas em `motivos` e `opcoes`, as chaves `situacoes` e `bloqueio`, e exigido, opcional ou desligado em `documentos`, copiados em `109-listas-e-exigencia.json`. `cadastros.conteudo_versao`, `empresas.bloqueio_versao` e a tabela `documentos_para_todos`. Desfazer tira as colunas e a tabela; o que cada pessoa já recebeu continua |
| `114-prazo-dos-dados` | `prazo` em `pedidos`: o último dia para responder um pedido sobre os dados. Os antigos ficam com 15 dias. Em `limites`: `relatoDeAcidente` e `prazoDosDados`. Desfazer tira só a coluna |
| `132-pix-devolvido` | Quanto de cada Pix pago voltou, o código do banco e a marca de conferir. A parte que voltou é outro ganho (`volta_de`); o da missão continua um só. `avisos_gateway` aceita `devolucao`. Desfazer falha se houver parte devolvida, para não perder valor |
| `133-pontos-da-comunidade` | `comunidade_reacoes` vira `comunidade_pontos`, e cada reação de antes vira um ponto. `visto_em` no perfil, `mostra.pontos` e o aviso `comunidade-pontos`. Desfazer devolve os pontos como "gostei" |
| `134-chegada-na-fila` | Quando a pessoa pediu revisão do cadastro, justificou a falta ou voltou a escrever no suporte: é de onde conta o prazo interno da equipe |
| `140-area-da-sessao` | `tipo` em `sessoes`: a área em que a sessão foi aberta. Conta que virar da equipe não leva para o painel uma sessão aberta sem código. Desfazer tira a coluna |
| `141-lacunas-do-painel` | `cancelada_motivo` em `missoes`, `cidade` e `uf` em `posicoes_cep`, o índice `auditoria_decisoes` e a chave `motivosDaEquipe`. Desfazer não tira a chave: o código antigo a ignora |
| `142-motivos-do-cancelamento` | A lista `cancelamento` em `motivos`. O que a equipe já trocou nas outras listas continua valendo. Desfazer não tira a lista |
| `143-imagem-do-seguro` | `imagem` no conteúdo `seguro`, vazia. O que a equipe já trocou continua valendo. Desfazer não tira o campo |
| `154-endereco-em-partes` | `endereco_partes` em `autonomos`: rua, número, complemento, bairro, cidade e estado. `endereco` continua, como linha pronta. Desfazer tira a coluna |
| `155-envio-do-convite` | `convite_envio` em `gestores`: quantas vezes o convite foi enviado, para refazer o endereço sem guardar o segredo. Desfazer tira a coluna |
| `160-taxa-que-voltou` | `taxa_voltou_centavos` em `repasses`: a taxa da antecipação que voltou com a parte devolvida pelo banco. Desfazer tira a coluna |
| `161-missoes-do-envio` | `itens_enviados` em `repasses`: as missões do Pix como saíram, guardadas quando uma parte volta. Desfazer tira a coluna |
| `165-tamanhos-da-camiseta` | `tamanhos` no conteúdo `camiseta`: a lista que a equipe troca em Sistema. O que a equipe já trocou continua valendo. Desfazer não tira o campo |
| `170-pix-em-feriado` | `repasse_depois_de` passa a olhar o feriado nacional, pela regra `REPASSE_FERIADO` da versão do ganho; a dúvida sobre o Pix fala disso. O dia já prometido não muda. Desfazer volta à conta sem feriado |
| `171-dados-de-uso` | `usos`: quantas vezes cada tela abriu, por dia e aparelho, sem conta, sessão ou IP. Desfazer apaga as contagens |
| `172-aviso-da-fatura` | `fatura-nao-confirmada` no conteúdo `avisos`: o texto de quando a equipe não acha o pagamento informado. O que a equipe já trocou continua valendo. Desfazer não tira o texto |
| `173-credencial-por-etapas` | `certificado_de` e `certificado_ate` podem faltar em `credenciais_gateway` enquanto é rascunho; para valer, o banco exige. Desfazer é recusado se houver rascunho sem certificado |
| `174-email-de-acesso` | `acesso-equipe` no conteúdo `emails`: o que a pessoa lê quando um dono dá acesso ao painel. O que a equipe já trocou continua valendo. Desfazer não tira o texto |
| `175-guarda-dos-arquivos` | `guardar_ate` em `arquivos`: até quando fica o documento de quem excluiu a conta ou da empresa que encerrou. A política de privacidade passa a dizer o prazo pela regra. Desfazer é recusado se houver documento guardado com prazo |
| `176-codigo-do-pix-na-recarga` | `codigo_pix` em `cobrancas`, único: o mesmo Pix nunca entra em duas recargas. Desfazer é recusado se houver recarga com código |
| `177-filas-com-prioridade` | `prioridade` em `emails`: o código que alguém espera na tela sai antes dos outros. Índice de `entregas` por canal, para notificação e e-mail saírem em filas separadas. Desfazer volta à ordem de chegada |
| `178-caixa-de-entrada` | `caixa_mensagens`: os e-mails de cada conta, cifrados, enquanto não há servidor de e-mail. Somem em 7 dias. Desfazer apaga as mensagens |
| `180-camiseta-recebida` | `camiseta_em` em `autonomos`: quando a equipe marcou que a pessoa recebeu. Quem já tinha recebido começa marcado. Desfazer apaga as marcas |
| `181-avisos-da-camiseta` | Textos: avisos de pedir a camiseta e de lembrar perto da missão, e a linha dela no e-mail de cadastro aprovado. Desfazer não tira os textos |
| `182-camiseta-por-foto` | `arquivo_id` em `camisetas`, modo `foto` e estado `analise`: quem já tem a camiseta envia uma foto. Avisos de toda missão em `opcoes.lembretes`. Versão nova das regras: 10 horas, suspensão de 1, 3 e 5 dias que trava a antecipação, curso em todas as funções. Desfazer apaga as fotos em análise e não tira textos nem regras |
| `179-aulas-dos-cursos` | `aulas_feitas` (até onde cada pessoa foi em cada curso) e `arquivos_partes` (o vídeo guardado em pedaços). Entrou no ar depois da 182. Desfazer apaga os arquivos das aulas |
| `183-curso-liberado-pela-equipe` | `equipe` entre as origens de `cursos_feitos`: treinamento confirmado na ficha da pessoa. Desfazer fecha as funções abertas assim |
| `184-camiseta-paga` | Em `camisetas`: `valor_centavos`, `entrega_centavos`, `regra_versao` e o estado `pagamento`, em que o comprovante do Pix espera a equipe. Pedido antigo fica com valor 0. Avisos do Pix confirmado e não confirmado. Desfazer cancela os que esperavam e não tira os textos |
| `185-localizacao-na-missao` | `posicoes_missao`: onde a pessoa estava na entrada, por último e na saída, uma linha de cada. Política de privacidade na versão 0.3, que pede novo aceite. Textos legais escritos pela equipe não mudam. Desfazer apaga as posições |
