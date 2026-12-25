# Perfil, reputação, cursos e fotos

Tudo começa em `/api/v1`. Só a própria pessoa, com sessão de autônomo, salvo onde está dito. Toda gravação aceita `Idempotency-Key`.

## Perfil e agenda

| Rota | Para quê |
|---|---|
| `GET /autonomo/perfil` | Os campos do perfil, com os nomes de `settings` do front |
| `PATCH /autonomo/perfil` | `apelido` (30), `bio` (160), `experiencias`, `transporte`, `contatoNome`, `contatoTelefone`, `endereco`. Só o que mudou |
| `GET /autonomo/perfil-publico` | "Como a loja vê": nome curto, nota, presença, funções, conquistas |
| `GET` e `PUT /autonomo/agenda` | `bloqueados` (dias) e `dias` (da semana). A lista vai inteira |

E-mail e celular **não** entram aqui: usam `/conta/contato`, com código. Trocar o endereço apaga a posição antiga.

Na agenda, só os dias **novos** são conferidos: precisam ser de hoje em diante (`dia-passado`) e sem missão marcada (`dia-com-missao`, com a lista `dias` do que tirar). `bloqueados` fica em `contas.preferencias`.

## Reputação

| Rota | Para quê |
|---|---|
| `GET /autonomo/reputacao` | Nota, estrelas, pontuação com as três partes, conquistas especiais e o que falta, presença |
| `GET /autonomo/avaliacoes?estrelas=&limite=&cursor=` | `estrelas`: `todas`, `5`, `4`, `3` (até 3). Páginas de 10 |
| `GET /autonomo/conquistas` | As 16, com `now`, `max`, `ok` e `left` |
| `POST` e `DELETE /avaliacoes/:id/contestacao` | `{ motivo, texto }`. Autônomo e empresa (permissão `conta`) |

Nota, presença, cursos e conquistas saem **só** de `fichaDe()`, em `missoes/requisitos.service.js`. A pontuação soma nota (40), presença (40) e experiência (20, até 25 missões). Sem nota e sem falta, vale 70.

Uma contestação por avaliação. Em análise, a nota continua valendo e dá para retirar; respondida, não volta. A equipe decide por `decidirNota(equipe, contestacaoId, { aceita, resposta }, ip)`: aceitar tira a nota e o comentário, e o original fica na auditoria. A loja que abre o perfil da pessoa nunca vê a contestação. `notasContestadas` diz também qual avaliação era (`role`, `date`, `stars`, `place`): aceita, ela sai da lista, e a resposta ainda precisa aparecer.

```json
{ "motivo": "A nota foi por engano", "texto": "Não trabalhei neste dia." }
```

## Cursos

`GET /cursos` (qualquer conta) e `POST /cursos/:id/concluir`. Funciona sem internet: `X-Feito-Em` diz quando foi. Vale a primeira conclusão. `libera` diz que a função só abre com o curso.

## Fotos

| Rota | Para quê |
|---|---|
| `PUT /conta/foto?x=&y=&z=&r=` | O corpo é a imagem, até 20 MB. Sem corte, usa o mesmo começo da tela |
| `PATCH /conta/foto` | `{ x, y, z, r }`: ajusta a foto guardada, sem enviar de novo |
| `DELETE /conta/foto` | Remove tudo |
| `PUT`, `PATCH`, `DELETE /empresa/foto` | A logo. Permissão `conta` |
| `GET /fotos/{autonomo ou empresa}/:id/{64, 128, 512 ou inteira}` | A imagem. A área no endereço é a de quem olha |
| `GET /fotos/convite/:token/{64, 128 ou 512}` | A logo na tela do convite, sem sessão |

A resposta traz `foto`, `fotoBase { src, w, h }` e `fotoCorte`, como o front guarda. Foto nova tem endereço novo.

**Quem vê:** a pessoa; e a loja onde ela tem lugar, se `fotoLojas` não estiver desligado. Gestor de uma unidade, só as pessoas dela. A logo: os gestores e os autônomos. A foto inteira, só o dono. Sem permissão, a resposta é 404.

Para listas, use `fotosDePessoas(ids)` e `logosDe(ids)`: uma consulta para todos.

Erros: `arquivo` (400) · `grande-demais` (413) · `ja-contestada` (409) · `ja-respondida`, `dia-passado`, `dia-com-missao` (422).
