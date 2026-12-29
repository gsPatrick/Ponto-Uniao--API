# Regras do negócio

Taxas, prazos, limites, funções e dados para receber ficam em `regras_versoes`. Cada troca cria uma versão inteira, com quem mudou, quando e por quê. Versão não muda nem some: o banco recusa.

**O que já existe segue a versão em que nasceu. O que é criado depois segue a nova.**

## Rotas (`/api/v1/equipe`, só a equipe)

| Rota | Para quê |
|---|---|
| `GET /regras` | Cada regra com nome, explicação, unidade, limites, valor inicial, valor atual e quando a troca vale. `definir: true`: falta o cliente confirmar o valor |
| `POST /regras/previa` | `{ base?, valores }`: o que mudaria e o que continua como está, sem salvar |
| `POST /regras` | `{ base, valores, motivo, senha? }`: publica uma versão. `valores` leva só o que muda |
| `GET /regras/historico` | As trocas, da mais nova à mais antiga, com filtro |
| `GET /regras/versoes/:versao` | Uma versão inteira |

`GET /api/v1/regras` mostra ao autônomo e à empresa só as regras de cada um. A taxa da empresa não vai para o autônomo, e os dados para receber não vão para ninguém por ali.

As mesmas regras vêm também em `valores`, com os nomes que a tela usa (`CONFIRM_FROM`, `CANCEL_UNTIL`, `INSURANCE`, `ROLES`...). `GET /api/v1/regras/:versao` traz os de uma versão antiga: a missão, a reserva e a inscrição em turma dizem a versão delas em `ruleVersion`, e a tela mostra a regra da época. Cada item de `mudancas` traz também `mudou: [{ regra, antes, depois }]`, com os nomes da tela.

| Erro | Quando |
|---|---|
| 409 `regra-mudou` | Outra pessoa salvou depois da `base`. Vem com `versao` e `mudancas` |
| 422 `nada-mudou` | Os valores são os atuais |
| 422 `pede-senha`, `senha-incorreta` | Trocar os dados para receber, ou uma regra só do dono, pede a senha de novo |
| 403 `so-o-dono` | Regra do dinheiro automático (`soDono: true`) trocada por quem não é dono |
| 422 `falta-para-ativar`, `nao-liberado` | Ligar o automático, descontar a taxa da pessoa ou passar a tarifa para a empresa: ainda não |
| 400 `curso-pedido` | Desligar os cursos com função ligada ou missão aberta que pede curso |
| 400 `dado-invalido` | Fora do limite; `campo` diz qual |

`textosACorrigir` lista só os termos e as dúvidas que a equipe reescreveu com o número à mão. O texto do código usa `{chaves}` e acompanha a regra sozinho.

## No código

```js
const { versao, valores } = await regrasAgora(transaction); // ação nova: grave regraVersao: versao
regrasDe(missao.regraVersao).EXTRA_MAX_H;                    // registro que já existe
```

- `regrasAgora` lê do banco e vale a mesma versão até o fim da transação.
- Registro lido por model já traz a sua versão carregada. Linha de SQL solto pede antes `carregarRegras([versoes])`.
- Em SQL, `regraSql("RESERVA_DIAS", "m.regra_versao")`.
- As constantes de `config/regras.js` servem para mostrar, e podem atrasar até 5 segundos.

| Quem manda | Regras |
|---|---|
| Versão da missão | Taxa, janela de reserva, entrada, tolerância, hora extra |
| Versão da reserva | Confirmação, cancelamento, faltas, suspensão e prazo para desfazer a falta |
| O próprio registro | Dia do repasse no ganho, taxa e prazo na antecipação, dados para pagar na recarga, vencimento no convite |

## Pontuação, conquistas e metas

- **Pesos:** nota, presença e experiência somam 100. `PONTUACAO_VALE` diz se a troca vale para todos na hora (`todos`) ou se cada missão conta com os pesos do dia em que foi publicada (`novas`).
- **Conquistas Confiança e Pontual:** abrem missões. Cada missão segue os critérios da versão dela.
- **Metas das 16 conquistas:** quando uma sobe, quem já tinha chegado fica com ela, em `conquistas_ganhas`.

## Partes que ligam e desligam

Comunidade, camiseta, seguro, cursos, cursos presenciais, antecipação e Vida. Desligada, a ação nova responde 422 `modulo-desligado`; ver, cancelar e terminar o que começou continuam. A Vida desligada responde 404. A tela lê `COMMUNITY`, `SHIRT`, `INSURANCE`, `COURSES`, `CLASSES`, `ADVANCE` e `LIFE` em `/v1/config`.
Rota nova de uma parte: `modulo("NOME_DA_REGRA")`, de `middlewares/modulo.js`, depois de `idempotencia`.

## O que não é regra do painel

Fica no código, com o motivo: tentativas e limites por minuto, prazo dos códigos, tamanho de arquivo e senha (segurança); prazo da LGPD, feriados nacionais e o piso de 6 meses dos registros de acesso (lei); fila do celular e dos e-mails (técnica).

## Prazos da equipe

As 21 regras `PRAZO_..._H` dizem em quantas horas corridas a equipe quer resolver cada fila: 0 é sem prazo, e todas começam em 0. O máximo é 1440, 60 dias. Só a equipe vê.

- O caso segue o prazo da versão que valia quando ele chegou. Não há coluna com o prazo: `equipe-painel/filas.constants.js` compara a hora da chegada com a hora de cada troca.
- Chegada é quando passou a esperar a equipe: a revisão pedida, a justificativa enviada, a mensagem nova depois da resposta, a denúncia.
- Pedido de dados (lei), carteira de trabalho, Pix e fatura têm o prazo deles e ficam de fora.
- Faltam em `lib/ruleList.js`, no front. Até lá, o grupo `prazos` está em `FALTA_NA_TELA`.

`SESSAO_EQUIPE_H`, a sessão do painel, vale na hora e só o dono troca. No front, é `TEAM_SESSION_HOURS`.

## Regra nova

1. Valor inicial em `config/regras.js`, no grupo `OUTRAS`, com `[EX]` se o cliente ainda não confirmou. Leia `regra.NOME`, dentro da função.
2. Limites em `equipe-regras.constants.js`.
3. Nome e explicação em `regras.constants.js`.
4. No front, `lib/rules.js` e `lib/ruleList.js`.

Versão antiga não tem a regra nova: ela recebe o valor inicial. Por isso o valor inicial não muda depois de publicado; troque pelo painel.

## RECEBER: para onde a empresa paga
`{ tipo, chave, titular, banco, instrucao }`. `tipo`: `cnpj`, `cpf`, `celular`, `email`, `aleatoria` ou vazio (chave de antes de 28/12/2026). Chave que não combina com o tipo: `chave-invalida`, e nada é salvo.

## Camiseta e suspensão (28/12/2026)
- `CAMISETA_VALOR` (49,99), `CAMISETA_ENTREGA` (0, só para receber em casa), `CAMISETA_PRAZO_DE` (10) e `CAMISETA_PRAZO_ATE` (15 dias, contados do Pix confirmado). Valor zero: camiseta de graça, sem comprovante.
- `LOCALIZACAO_LIGADA` (sim), `LOCALIZACAO_OBRIGATORIA` (não, vale a regra do dia da reserva), `LOCALIZACAO_CADA_MIN` (5) e `LOCALIZACAO_GUARDA_DIAS` (90): onde a pessoa está durante a missão. Só a equipe vê.
- `CAMISETA_NA_RESERVA` (começa em sim): só reserva quem já tem a camiseta. Vale a regra de agora, e só com `CAMISETA_OBRIGATORIA`.
- `SUSPENSAO_SEM_ANTECIPAR`: suspensa por falta, a pessoa não antecipa (422 `suspensa`). O Pix da semana sai normalmente. Vale a versão da reserva que virou falta.
- A migração 182 publica uma versão com missão de até 10 horas, suspensão de 1, 3 e 5 dias, a trava acima ligada e curso em todas as funções. Só troca o que a equipe não tinha mudado.
