# Painel da equipe

Só para contas do tipo `equipe`. Outra conta recebe 401.

Pedido, resposta e erros de cada rota: [Painel-Rotas](Painel-Rotas.md).

| Rota | Para quê |
|---|---|
| `GET /api/v1/equipe/painel?de=&ate=` | Números do período (padrão: últimos 30 dias, até um ano) e a foto de agora |
| `GET /api/v1/equipe/agenda` | O que fazer, para quem e até quando. Sai da mesma lista de `/filas`: `equipe-painel/filas.constants.js` |
| `GET /api/v1/equipe/dinheiro/saldos-baixos` | Unidades com saldo abaixo da regra `SALDO_BAIXO` |
| `GET /api/v1/equipe/filas` | Só quanto espera em cada fila, e desde quando |
| `GET /api/v1/equipe/missoes` | Missões de todas as empresas |
| `GET /api/v1/equipe/missoes/:id` | Uma missão, com as pessoas. Fica na auditoria |
| `GET /api/v1/equipe/carteiras?situacao=` · `POST /carteiras/:id/decisao` | Carteira de trabalho. `anterior` traz a que valia antes da troca, ou `null`. `aceitar` (com `funcoes`, se nem todas valem) ou `recusar` (com `recusa`) |
| `GET /api/v1/equipe/pessoas/:id/reservas` | O que a pessoa tem marcado: `agora` (já começou, com o contato da loja) e `futuras`, da mais próxima à mais distante |
| `POST /api/v1/equipe/pessoas/:id/reservas/cancelar` | `{ reservas: [id], motivo }` → `{ canceladas, naoDeu: [{ id, motivo, texto }] }`. Uma que falha não segura as outras |
| `POST /api/v1/equipe/missoes/faltas/:id/desfazer` | `{ motivo }`. Sem prazo; o da loja é regra. Os dois lados leem o motivo |
| `PUT /api/v1/equipe/pessoas/:id/chave-pix` | `{ tipo?, chave, senha, identidade, pedido? }` |
| `GET /api/v1/equipe/alertas?situacao=&conta=` · `POST /alertas/:id/decisao` | Suspeitas |
| `GET` e `POST /api/v1/equipe/turmas` · `GET` e `PUT /turmas/:id` · `POST /turmas/:id/cancelar` e `/marcas` | Turmas presenciais |

## Recusa, suspeita e reservas

- `recusa` é o id de um motivo de `config/conteudo/recusas.js`. Erro de envio devolve o que valia antes. Suspeita de fraude não devolve, pede `nota` (só da equipe) e abre um alerta.
- O alerta trava reservas novas da conta inteira, se `FRAUDE_BLOQUEIA_CONTA` valia ao marcar. A pessoa só lê "em verificação".
- `{ decisao: "limpar", nota, aceitar?, funcoes? }` solta na hora. `{ decisao: "confirmar", nota }` mantém a trava. Desativar a conta é outro passo.
- As reservas já feitas não caem sozinhas. Marque o alerta primeiro e cancele depois: são duas chamadas. Não conta como falta, o lugar reabre e o valor segue reservado para quem assumir.

## Chave Pix de conta desativada

Só com a conta desativada (`conta-ativa` 422), a senha de quem está no painel e `identidade`: como a equipe conferiu quem é. As conferências são as mesmas de quando a pessoa troca. O Pix que espera a equipe vai para a chave nova; o já pago não muda. A pessoa recebe aviso e e-mail.

## Dúvidas e termos

Trocar pede `base` e `motivo`, e guarda o histórico: veja [Conteúdo](Conteudo.md). `GET /conteudos` traz `chaves`: `{ todos, empresa }`, cada uma com `nome` e o `valor` de hoje. Em `duvidas` e `legal`, chave que não existe ou não fecha responde 400. `{taxa}` só vale em `duvidas.empresa` e `legal.mudancas.empresa`: o autônomo nunca lê a taxa.

## Dinheiro à mão

Com `PAGAMENTOS_MODO=manual`, a API nunca move dinheiro. A equipe recebe e paga pelo banco e marca aqui o que aconteceu. As tarefas automáticas não reenviam nem dão como falha o que espera a equipe.
Tudo fica em `/api/v1/equipe/dinheiro`:

| Rota | Para quê |
|---|---|
| `GET /caixa` | De quem é o dinheiro na conta: saldo das empresas, reservado em missões e das pessoas |
| `GET /ganho?de=&ate=` | O que já é do Ponto União (horas confirmadas e antecipação paga) separado do que ainda pode entrar |
| `GET /recargas` e `POST /recargas/:id/confirmar` ou `/recusar` | Ver Faturas e saldo |
| `POST /unidades/:unidade/saldo` · `POST /movimentos/:id/corrigir` | Saldo posto direto e correção |
| `GET /repasses`, `/repasses/semana`, `/repasses.csv` | Ver Ganhos |

Cada ação grava quem fez, quando e de qual IP.

## Painel

- `hoje`: missões do dia, acontecendo agora e vagas abertas.
- `missoes`: do período. `preenchimento` e `presenca` são porcentagens, ou `null` sem dados.
- `contas`: ativos, novos, suspensos e bloqueados.
- `dinheiro`: a receber, vencido, saldo das empresas, recebido, taxas, a repassar e repassado. Em reais.
- `porDia`: só os dias que tiveram missão.
- `filas`: `{ quantos, desde }` de cada fila, com `alertas` abertos e `turmas` que já terminaram sem chamada.
- `tarefasComFalha`: tarefa automática que falhou na última vez.

## Missões

Filtros: `quando` (`proximas`, `acontecendo`, `encerradas`, `canceladas`, `todas`), `empresa`, `funcao`, `de`, `ate`, `comVaga`, `busca` (empresa, unidade ou pessoa), `limite` e `cursor`. Em `casos`, cada `id` abre em `/equipe/missoes/casos/:id`. O código da entrada nunca sai.
