# Perfil, reputação, cursos e fotos

Tudo começa em `/api/v1`. Só a própria pessoa, com sessão de autônomo, salvo onde está dito. Toda gravação aceita `Idempotency-Key`.

## Perfil e agenda

| Rota | Para quê |
|---|---|
| `GET /autonomo/perfil` | Os campos do perfil, com os nomes de `settings` do front |
| `PATCH /autonomo/perfil` | `apelido` (30), `bio` (160), `experiencias`, `transporte`, `contatoNome`, `contatoTelefone`, `cep`, `endereco`, `enderecoPartes` (`rua`, `numero`, `complemento`, `bairro`, `cidade`, `uf`; com elas, a API monta `endereco`, e sem `cep` no pedido o CEP e a distância ficam como estão). Só o que mudou |
| `GET /autonomo/perfil-publico` | "Como a loja vê": nome curto, nota, presença, funções, conquistas |
| `GET` e `PUT /autonomo/agenda` | `bloqueados` (dias) e `dias` (da semana). A lista vai inteira |

E-mail e celular **não** entram aqui: usam `/conta/contato`, com código. Trocar o endereço apaga a posição antiga.

Na agenda, só os dias **novos** são conferidos: precisam ser de hoje em diante (`dia-passado`) e sem missão marcada (`dia-com-missao`, com a lista `dias` do que tirar). `bloqueados` fica em `contas.preferencias`.

## Reputação

| Rota | Para quê |
|---|---|
| `GET /autonomo/reputacao` | Nota, estrelas, pontuação com as três partes, conquistas especiais e o que falta, presença |
| `GET /autonomo/avaliacoes?estrelas=&limite=&cursor=` | `estrelas`: `todas`, `5`, `4`, `3` (até 3). Páginas de 10 |
| `GET /autonomo/conquistas` | As 16, com `now`, `max`, `ok` e `left`. Na base, `numeros.ganhas` traz os nomes das que a pessoa já tinha quando a meta subiu |
| `POST` e `DELETE /avaliacoes/:id/contestacao` | `{ motivo, texto }`. Autônomo e empresa (permissão `conta`) |

Nota, presença, cursos e conquistas saem **só** de `fichaDe()`, em `missoes/requisitos.service.js`. A pontuação soma nota (40), presença (40) e experiência (20, até 25 missões); os pesos são do painel. Sem nota e sem falta, vale 70.

Uma contestação por avaliação. Em análise, a nota continua valendo e dá para retirar; respondida, não volta. A equipe decide por `decidirNota(equipe, contestacaoId, { aceita, resposta }, ip)`: aceitar tira a nota e o comentário, e o original fica na auditoria. A loja que abre o perfil da pessoa nunca vê a contestação. `notasContestadas` diz também qual avaliação era (`role`, `date`, `stars`, `place`): aceita, ela sai da lista, e a resposta ainda precisa aparecer.

```json
{ "motivo": "A nota foi por engano", "texto": "Não trabalhei neste dia." }
```

## Cursos

**Como o curso abre a função.** `way`: `app` (sem o campo, é este), `presencial` ou `ambos`. No presencial, concluir no aplicativo responde 422 `so-presencial`, e quem abre é a turma concluída ou a equipe, na ficha da pessoa. Nos dois, as duas partes valem em qualquer ordem: a do aplicativo fica em `aulas_feitas` com a aula `*`. `by`: `ponto` ou `empresa`, quem dá o treinamento. `card: false`: a carteira de trabalho não abre a função (422 `so-treinamento`). Tudo fica na chave `cursos`, com versão e histórico. Quem já tinha aberto continua. Com as turmas desligadas, nenhuma função ativa pode pedir treinamento presencial.

**Aulas.** Um curso pode ter `lessons`: `leitura` (texto, com foto opcional), `video` (MP4 ou MOV) e `arquivo` (PDF). `GET /cursos` e `/config`, que é pública, trazem só `id`, `type`, `title` e `seconds`; `GET /cursos/:id` traz o texto e o código do arquivo, com `aulasFeitas`. `GET /cursos/arquivos/:id` abre o arquivo e aceita `Range`, que o iPhone exige. `POST /cursos/:id/aulas/:aula/concluir` marca uma aula. Concluir o curso com aula faltando dá 403 `faltam-aulas`; quem já tinha concluído não volta a dever quando entra aula nova. `CURSO_VIDEO_INTEIRO` é cobrada pela tela, e não pela API.

`GET /cursos` (qualquer conta) e `POST /cursos/:id/concluir`. Funciona sem internet: `X-Feito-Em` diz quando foi. Vale a primeira conclusão. `libera` diz que a função só abre com o curso.

`itens` são os cursos feitos aqui no aplicativo; `turmas`, os cursos com dia e lugar.

### Turmas presenciais

Pasta `features/turmas`, tabelas `turmas` e `turma_inscricoes`. (`inscricoes` é outra coisa: os avisos do aparelho.)

- `POST` e `DELETE /cursos/turmas/:id/inscricao` devolvem `{ turma }`, com os lugares que restam e até quando dá para sair. Em `mine`, `at` e `ruleVersion` dizem quando e com qual regra a pessoa entrou; `changedAt`, a última troca de dia da turma.
- Cada turma tem o seu limite, que começa em `TURMA_LUGARES`. Baixar o limite não tira ninguém: só fecha novas inscrições.
- O prazo para sair é `TURMA_CANCELA_ATE_H`, da regra do dia da inscrição. Se a turma mudou de dia ou foi cancelada, dá para sair até o começo.
- O horário não pode bater com missão reservada, contando a hora extra aceita, nem com outra turma. `turmaNoHorario()` faz o caminho contrário, dentro da transação da reserva.
- A equipe marca `presente`, `concluiu` ou `faltou` por `marcarTurma()`. Concluir libera a função, com origem `turma`; desmarcar tira só o que aquela turma liberou.
- Quem entra: `conferirQuemEntra()`, em `turmas-quem-entra.service.js`, e só ali. Conta suspensa se inscreve. Em verificação, vale a regra `VERIFICACAO_ENTRA_TURMA`, que começa em Sim. Em Não, ela recebe `conta-em-verificacao` (422), e quem já está inscrito fica.
- **Conta desativada ou com exclusão pedida perde na hora os lugares das turmas que ainda não começaram**, mesmo fora do prazo. `sairDasTurmas()` roda na mesma transação, avisa a pessoa e grava `turma.sair` na auditoria. Turma que começou não muda. Reativar não devolve o lugar.
- `turma_inscricoes.saida` diz por que a pessoa saiu: `pessoa`, `conta-desativada` ou `exclusao`.

Erros: `turma-lotada` (409) · `turma-cancelada`, `turma-sem-data`, `turma-comecou`, `horario-ocupado`, `horario-de-turma`, `prazo` (422).

### Carteira de trabalho

Quem já trabalhou na função envia o PDF da carteira digital e não precisa do curso. É opcional.

1. `POST /cursos/carteira` reserva o arquivo; `PUT` no endereço `enviarPara`; `POST /cursos/carteira/confirmar` com `{ arquivo, funcoes }`. Só PDF, um envio por vez, com `ate` em dias úteis (`CARTEIRA_ANALISE_DIAS`).
2. A equipe responde com `decidirCarteira()` (`cursos/carteira-decidir.service.js`): aceita tudo, uma parte, ou recusa com motivo.
3. Aceita, a função abre com `pelaCarteira: true` e **não** conta como curso nas conquistas. Fazer o curso depois passa a contar.
4. **Trocar uma carteira aceita volta para análise.** O que ela liberava fecha para reserva nova e entra no envio novo. Reserva feita não cai, e função com curso feito continua aberta.

5. **Recusa com código.** Os motivos ficam em `config/conteudo/recusas.js`, para a carteira e os documentos. Erro de envio devolve a carteira aceita antes, com as funções e a validade dela (`voltou: true`). Suspeita não devolve, abre um alerta e manda a pessoa ao suporte (`suporte: true`), com texto neutro.

### Conta em verificação

Pasta `features/alertas`. `abrirAlerta()` registra quem marcou, quando, a nota interna e a versão da regra. Enquanto houver um alerta aberto ou confirmado, a pessoa não faz reserva nova em nenhuma função, se `FRAUDE_BLOQUEIA_CONTA` for Sim no dia do alerta. `contaEmVerificacao(contaId, transaction)` responde isso para a reserva. `decidirAlerta()` limpa (libera na hora e avisa) ou confirma (a trava fica). Limpar um não libera se houver outro.

A nota interna só existe em `alertas`: não vai para a pessoa, o aviso, o e-mail, a auditoria nem a cópia dos dados.

`funcaoLiberada(contaId, funcao, transaction)`, em `cursos/cursos.service.js`, diz se a função está aberta agora. `fichaDe().cursos` segue a mesma conta.

Erros: `em-analise` (409) · `so-pdf`, `funcao` (400) · `sem-arquivo`, `ja-liberada` (422).

## Fotos

| Rota | Para quê |
|---|---|
| `PUT /conta/foto?x=&y=&z=&r=` | O corpo é a imagem, até 20 MB. Sem corte, usa o mesmo começo da tela |
| `PATCH /conta/foto` | `{ x, y, z, r }`: ajusta a foto guardada, sem enviar de novo |
| `DELETE /conta/foto` | Remove tudo |
| `PUT`, `PATCH`, `DELETE /empresa/foto` | A logo. Permissão `conta` |
| `GET /fotos/{autonomo ou empresa}/:id/{64, 128, 512 ou inteira}` | A imagem. A área no endereço é a de quem olha |
| `GET /fotos/convite/:token/{64, 128 ou 512}` | A logo na tela do convite, sem sessão |

Se outra foto chegar durante o ajuste, responde `foto-mudou` (409).

A resposta traz `foto`, `fotoBase { src, w, h }` e `fotoCorte`, como o front guarda. Foto nova tem endereço novo.

**Quem vê:** a pessoa; e a loja onde ela tem lugar, se `fotoLojas` não estiver desligado. Gestor de uma unidade, só as pessoas dela. A logo: os gestores e os autônomos. A foto inteira, só o dono. Sem permissão, a resposta é 404.

Para listas, use `fotosDePessoas(ids)` e `logosDe(ids)`: uma consulta para todos.

Erros: `arquivo` (400) · `grande-demais` (413) · `ja-contestada` (409) · `ja-respondida`, `dia-passado`, `dia-com-missao` (422).
