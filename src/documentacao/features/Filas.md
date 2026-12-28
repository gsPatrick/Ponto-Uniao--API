# Filas, envios em massa e pico
Regra do Patrick, 28/12/2026: **nada é disparado dentro do pedido.** O pedido grava e responde; quem manda é a fila. A fila mora no Postgres: não há outro programa para instalar, pagar ou vigiar.

## O caminho de cada envio
| O quê | Grava em | Quem manda | Quando |
|---|---|---|---|
| E-mail (código, senha, fatura…) | `emails`, cifrado | tarefa `emails` | na hora em que é chamada, e a cada 10 s para o que falhou |
| Aviso e notificação | `eventos` → `entregas` | `avisos-distribuir` e `avisos-entregar` | a cada 5 s |
| Aviso por e-mail | `entregas` | `avisos-email` | a cada 5 s, em fila própria |
| Distância de um endereço novo | o próprio endereço | `posicoes` | na hora em que é chamada, e a cada 10 min |

- **Chamar:** `acordar("emails")`, de `queues/acordar.js`, manda um recado pelo banco. Recado perdido não perde trabalho.
- **Prioridade:** e-mail que vence em até 60 minutos, como o código, sai antes dos outros.
- **Falhou:** espera cada vez mais e tenta de novo, até desistir. Duas cópias da API nunca mandam o mesmo (`FOR UPDATE SKIP LOCKED`).

## Muitos de uma vez
- `avisarVarios(lista, transaction)` dentro da transação; `avisarEmTurmas(lista)` nas tarefas, de 200 em 200. Nunca `avisar` dentro de um laço.
- `mandarEmails(lista)` e `tentarEmails(lista)`. Nunca `mandarEmail` dentro de um laço.

## Pico
- `middlewares/vez.js`: atende até o dobro de `DATABASE_POOL` ao mesmo tempo, segura mais `PEDIDOS_JUNTOS` e recusa o resto com 503 e o tempo para voltar. Tela ao vivo e aviso do banco ficam de fora.
- Missão disputada: quem chega depois de lotar ouve "lotada" antes de entrar na fila da trava (`jaLotou`, em `reserva.service.js`). O lugar continua sendo dado só com a trava.
- Fotos: duas por vez (`utils/pesado.js`).

## Memória curta (cache)
Regras, textos, funções e configurações ficam na memória da API e são conferidos a cada 5 segundos; quem grava lê o banco na hora. CEP consultado fica guardado. **Saldo, vaga, ganho e sessão nunca ficam em cache:** um valor velho ali é dinheiro errado ou conta aberta.

## O que continua na hora, de propósito
O botão "testar notificação", o e-mail de teste do painel e o teste de conexão da Efí: a pessoa está esperando o resultado. A consulta de CNPJ e de CEP também, porque preenche a tela.

## Processo à parte
Com `TAREFAS_NA_API=nao` na API e `npm run fila` ao lado, um envio grande não disputa o processador com quem está usando. Vale a pena com dois núcleos ou mais.
