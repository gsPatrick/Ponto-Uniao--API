# Tarefas automáticas

`src/queues/tarefas.js` tem a lista. `iniciarFila()` liga e `pararFila()` espera o que está no meio.

- **Uma vez só:** a trava fica no Postgres. Com duas cópias da API, uma faz e a outra pula.
- **Pode repetir:** cada tarefa procura o que falta fazer, então rodar de novo não repete o efeito.
- **API desligada:** ao voltar, faz o que ficou para trás.
- **Sem tomar a API:** as tarefas usam as mesmas conexões de quem está na API, então cada uma ocupa no máximo duas. `sobras` e `horas-sozinhas` ocupam uma, em lotes de 100, por 20 segundos (`emLotes`, em `utils/cada-um.js`). O que falta continua na próxima vez.
- **Sem conexão livre:** a tarefa para na hora. Insistir só tiraria a vez de quem está na API.
- **Erro:** não para as outras. Tenta de novo em 5 minutos. A tabela `tarefas` guarda a última vez, se deu certo e o motivo.

| Tarefa | Quando | O que faz |
|---|---|---|
| `avisos-distribuir`, `avisos-entregar`, `avisos-email` | 5 s | Ver [Avisos](Avisos.md) |
| `reservas-suspensas` | 1 min | Quem levou falta perde as reservas que ainda não começaram. Avisa a pessoa, a loja e quem espera |
| `sem-confirmacao` | 1 min | Passou o prazo da reserva e não confirmou: perde o lugar e fica suspenso as horas da regra, sem contar falta |
| `pedir-presenca` | 1 min | Pede a confirmação quando o prazo da reserva abre |
| `lembretes` | 1 min | 1, 3 ou 12 h antes, como a pessoa escolheu |
| `vagas-em-aberto` | 1 min | Falta gente perto do início (`VAGA_VAZIA_H`, 24 h): avisa a loja |
| `fim-da-missao` | 1 min | `SAIDA_ATE_MIN` (30) depois do fim, na versão da missão, avisa quem ficou sem check-in ou check-out, e a loja |
| `sobras` | 1 min | Missão paga antes: o lugar vazio volta para o saldo |
| `horas-sozinhas` | 5 min | Confirma as horas no prazo que a empresa escolheu |
| `conferir-pagamentos` | 5 min | Pergunta ao banco o que ficou sem resposta |
| `repasses` | sexta, 6h | Um Pix por pessoa |
| `faturas` | dia 1, 4h | Fecha o mês |
| `bloqueio`, `vencimentos` | todo dia, 6h e 9h | Fatura vencida e perto de vencer |
| `suspensoes` | 10 min | Encerra a que venceu e avisa |
| `exclusoes` | 10 min | Apaga a conta de quem pediu para sair suspenso, quando a suspensão termina |
| `encerramentos` | 10 min | Encerra a empresa que pediu, quando não resta nada em aberto |
| `posicoes` | Na hora em que é chamada, e a cada 10 min | Completa a posição de quem tem CEP e ainda não tem distância |
| `vagas-perto` | 10 min | Vaga nova até `PERTO_KM` (30) [EX], no máximo um aviso por dia [EX] |
| `limite-do-mes` | 1 h | 80% do limite, e quando passa |
| `saldo-baixo` | 10 min | Unidade com menos de `SALDO_BAIXO` reais [EX]: um aviso por recarga |
| `convites`, `documentos` | todo dia, 9h | O que venceu ou vence amanhã |
| `documentos-para-todos` | 1 min | Pede o documento que a equipe quer de todos, 200 por vez |
| `credenciais` | todo dia, 9h | Avisa os donos antes de o certificado da Efí vencer e apaga a credencial antiga depois de 30 dias |
| `limpeza` | todo dia, 3h | Ver abaixo |

Horários de Brasília. `vagas-perto` depende da posição da loja e da pessoa.

## Limpeza

| O que sai | Depois de |
|---|---|
| Códigos, desafios e limites vencidos | 1 dia |
| Chaves de repetição | 7 dias |
| Documento de quem já saiu, com o prazo de guarda vencido | na limpeza seguinte |
| Aparelho de sessão encerrada | na limpeza seguinte |
| Arquivo pedido que não chegou, ou trocado | 1 dia |
| Anexo que não entrou em nenhuma mensagem | 1 dia |
| Conteúdo que já saiu do banco e ainda está no armazenamento | na limpeza seguinte, até conseguir |
| Rascunho de cadastro parado, com os documentos | Regra `RASCUNHO_DIAS`, 180 dias |
| Entrega de aviso já fechada (enviada, dispensada ou que falhou) | 30 dias [EX], como o e-mail |
| Aviso de passagem (`perto`, `abriu`, `presenca`, `lembrete`, `vagas`, `chegou`) de missão que acabou | 90 dias [EX]: 60 no sino e 30 de folga |
| `registros_acesso`, de quem excluiu a conta | O prazo do dia da exclusão (`GUARDA_ACESSO_MESES`, 6 meses, e nunca menos), contado do último uso; com alerta aberto ou confirmado, espera |
| Envio interrompido (`.novo`) na pasta local | 1 dia sem mudar |

Entregas e avisos saem em lotes de 500. Arquivo em uso nunca sai.

### O que fica, e por quê

| Fica | Motivo | Recomendação |
|---|---|---|
| `auditoria` | Prova do que foi feito. **Nunca se apaga** até o advogado dizer o prazo | Esperar o prazo |
| `sessoes` encerradas ou sem uso | Têm IP e data: são registro de acesso. A política promete pelo menos 6 meses, e o prazo máximo não foi decidido | Apagar depois de 6 meses, menos as de conta com alerta aberto. Ao excluir a conta, elas saem e fica só `registros_acesso` |
| Os outros `eventos` | A `chave` impede a tarefa de avisar outra vez, e alguns contam uma decisão sobre a conta | Depois do prazo, apagar o texto e guardar a chave |
| `avisos_lidos` | Diz o que já foi lido no sino | Apagar junto com o aviso, quando os outros `eventos` tiverem prazo |
| Contas | Dependem do prazo da LGPD | Esperar o prazo |

## Nova tarefa

Crie o service em `features/tarefas`, com `chave` única no aviso, e acrescente uma linha em `tarefas.js`.
