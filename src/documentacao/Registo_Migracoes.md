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
