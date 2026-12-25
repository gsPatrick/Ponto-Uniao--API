# Painel da equipe

Só para contas do tipo `equipe`. Outra conta recebe 401.

| Rota | Para quê |
|---|---|
| `GET /api/v1/equipe/painel?de=&ate=` | Números do período (padrão: últimos 30 dias, até um ano) e a foto de agora |
| `GET /api/v1/equipe/filas` | Só quanto espera em cada fila, e desde quando |
| `GET /api/v1/equipe/missoes` | Missões de todas as empresas |
| `GET /api/v1/equipe/missoes/:id` | Uma missão, com as pessoas. Fica na auditoria |

## Painel

- `hoje`: missões do dia, acontecendo agora e vagas abertas.
- `missoes`: do período. `preenchimento` e `presenca` são porcentagens, ou `null` sem dados.
- `contas`: ativos, novos, suspensos e bloqueados.
- `dinheiro`: a receber, vencido, saldo das empresas, recebido, taxas, a repassar e repassado. Em reais.
- `porDia`: só os dias que tiveram missão.
- `filas`: `{ quantos, desde }` de cada fila.
- `tarefasComFalha`: tarefa automática que falhou na última vez.

## Missões

Filtros: `quando` (`proximas`, `acontecendo`, `encerradas`, `canceladas`, `todas`), `empresa`, `funcao`, `de`, `ate`, `comVaga`, `busca` (empresa, unidade ou pessoa), `limite` e `cursor`. Em `casos`, cada `id` abre em `/equipe/missoes/casos/:id`. O código da entrada nunca sai.
