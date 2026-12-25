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

| Erro | Quando |
|---|---|
| 409 `regra-mudou` | Outra pessoa salvou depois da `base`. Vem com `versao` e `mudancas` |
| 422 `nada-mudou` | Os valores são os atuais |
| 422 `pede-senha`, `senha-incorreta` | Trocar os dados para receber pede a senha de novo |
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

## Regra nova

1. Valor inicial em `config/regras.js`, com `[EX]` se o cliente ainda não confirmou, e nas duas listas do arquivo.
2. Limites em `equipe-regras.constants.js`.
3. Nome e explicação em `regras.constants.js`.
4. No front, `lib/rules.js` e `lib/ruleList.js`.

Versão antiga não tem a regra nova: ela recebe o valor inicial. Por isso o valor inicial não muda depois de publicado; troque pelo painel.
