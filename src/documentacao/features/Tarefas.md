# Tarefas automáticas

`src/queues/tarefas.js` tem a lista. `iniciarFila()` liga e `pararFila()` espera o que está no meio.

- **Uma vez só:** a trava fica no Postgres. Com duas cópias da API, uma faz e a outra pula.
- **Pode repetir:** cada tarefa procura o que falta fazer, então rodar de novo não repete o efeito.
- **API desligada:** ao voltar, faz o que ficou para trás.
- **Erro:** não para as outras. Tenta de novo em 5 minutos. A tabela `tarefas` guarda a última vez, se deu certo e o motivo.

| Tarefa | Quando | O que faz |
|---|---|---|
| `avisos-distribuir`, `avisos-entregar` | 5 s | Ver [Avisos](Avisos.md) |
| `sem-confirmacao` | 1 min | Menos de 2 h para começar e não confirmou: perde o lugar, sem falta |
| `pedir-presenca` | 1 min | Pede a confirmação a partir de 12 h antes |
| `lembretes` | 1 min | 1, 3 ou 12 h antes, como a pessoa escolheu |
| `vagas-em-aberto` | 1 min | Menos de 24 h e falta gente: avisa a loja |
| `fim-da-missao` | 1 min | 30 min depois do fim, avisa quem ficou sem check-in ou check-out, e a loja |
| `sobras` | 1 min | Missão paga antes: o lugar vazio volta para o saldo |
| `horas-sozinhas` | 5 min | Confirma as horas no prazo que a empresa escolheu |
| `conferir-pagamentos` | 5 min | Pergunta ao banco o que ficou sem resposta |
| `repasses` | sexta, 6h | Um Pix por pessoa |
| `faturas` | dia 1, 4h | Fecha o mês |
| `bloqueio`, `vencimentos` | todo dia, 6h e 9h | Fatura vencida e perto de vencer |
| `suspensoes` | 10 min | Encerra a que venceu e avisa |
| `exclusoes` | 10 min | Apaga a conta de quem pediu para sair suspenso, quando a suspensão termina |
| `encerramentos` | 10 min | Encerra a empresa que pediu, quando não resta nada em aberto |
| `posicoes` | 10 min | Completa a posição de quem tem CEP e ainda não tem distância |
| `vagas-perto` | 10 min | Vaga nova até 30 km [EX], no máximo um aviso por dia [EX] |
| `limite-do-mes` | 1 h | 80% do limite, e quando passa |
| `convites`, `documentos` | todo dia, 9h | O que venceu ou vence amanhã |
| `limpeza` | todo dia, 3h | Ver abaixo |

Horários de Brasília. `vagas-perto` depende da posição da loja e da pessoa.

## Limpeza

| O que sai | Depois de |
|---|---|
| Códigos, desafios e limites vencidos | 1 dia |
| Chaves de repetição | 7 dias |
| Aparelho de sessão encerrada | na limpeza seguinte |
| Arquivo pedido que não chegou, ou trocado | 1 dia |
| Rascunho de cadastro parado, com os documentos | 180 dias [EX] |

Arquivo em uso nunca sai. Contas, sessões e avisos antigos também ficam, até o prazo ser decidido.

## Nova tarefa

Crie o service em `features/tarefas`, com `chave` única no aviso, e acrescente uma linha em `tarefas.js`.
