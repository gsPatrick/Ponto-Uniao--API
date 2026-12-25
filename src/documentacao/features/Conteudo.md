# Conteúdo, comunidade e vida

## Conteúdo (`GET /api/v1/config`, sem sessão)

Funções, regras, cursos, dicas, frases, versículos, conquistas, motivos, dúvidas, textos legais, feriados, emergência, WhatsApp, seguro e camiseta. Vem com `versao` e `ETag`: mande `If-None-Match` e receba `304` se nada mudou.

O padrão fica em `src/config/conteudo/`. `aplicativo.minima` é a versão mais antiga do aplicativo que ainda funciona: só muda no código, junto com a mudança que quebra as telas antigas. A tabela `conteudos` guarda só o que a equipe trocou.

## Trocar (`/api/v1/equipe`, só a equipe)

| Rota | Para quê |
|---|---|
| `GET /conteudos` | O valor de cada chave e se foi trocado |
| `PUT /conteudos/:chave` | `{ valor }`, no formato da chave |
| `DELETE /conteudos/:chave` | Volta ao padrão |

Chaves: `funcoes`, `regras`, `legal`, `cursos`, `dicas`, `frases`, `versiculos`, `assuntos`, `novidades`, `duvidas`, `emergencia`, `whatsapp`, `seguro`, `localCamiseta`. O valor anterior fica na auditoria. Curso que já existe não pode sair: a reserva depende dele. As turmas presenciais saíram daqui: têm tabela própria (ver Perfil e Reputação).

```json
{ "valor": [{ "id": "f1", "text": "Um dia de cada vez." }] }
```

### Funções, regras e termos

Valem em até 5 segundos em todas as cópias da API, sem reiniciar.

| Chave | Cuidados |
|---|---|
| `funcoes` | `[{ id, nome, centavos, curso?, conquista?, ativa? }]`, a lista inteira. O valor novo só entra em missão nova. Função que existe não sai: use `ativa: false`. Com `curso: true`, o curso de mesmo id precisa existir antes. Não tem `DELETE`. Salvar aqui publica uma versão das regras |
| `regras` | Continua aceito, e publica uma versão. O jeito novo é [Regras](Regras.md), com motivo, histórico e aviso quando outra pessoa salvou antes. A resposta traz `textosACorrigir`, só com o que a equipe reescreveu com o número à mão |
| `legal` | `{ versao, data, mudancas, textos }`. A versão precisa ser maior que a atual, sem partes entre `[[ ]]`. Todos precisam aceitar de novo. Não tem `DELETE`: publique outra versão |

Mudou uma regra citada nos termos? A versão dos termos sobe sozinha e pede novo aceite, dizendo o que era e o que é.

Dúvidas e termos usam `{chaves}` no lugar dos números: `{confirmar_entre}`, `{sem_confirmar}`, `{cancelar_ate}`, `{faltas}`, `{seguidas}`, `{repasse}`, `{antecipar}`, `{pagar}` e outras, em `config/regras-texto/frases.js`. O painel mostra e aceita as chaves; `GET /config` entrega o texto pronto. `{taxa}` só funciona nas dúvidas e mudanças da empresa e nunca traz o número: vira "Você vê a taxa antes de publicar." Esta rota responde sem login, e o autônomo não pode ver quanto a empresa paga. Frase que não se aplica some, como a das missões seguidas com o limite desligado.

A pasta `config/regras-texto` é igual a `FRONT/lib/regras-texto`: mude nos dois lados. Um teste acusa a diferença. Texto legal mudou? Suba `VERSAO` em `textos/meta.js`.

No código, ação nova lê `regrasAgora(transaction)` e registro que já existe lê `regrasDe(versao)`. Veja [Regras](Regras.md).

**WhatsApp e seguro ainda são exemplo:** o número está vazio e `seguro.valendo` é `false`.

## Comunidade (`/api/v1/comunidade`, autônomo)

| Rota | Para quê |
|---|---|
| `GET /dicas?assunto=&limite=&cursor=` | Dicas com a soma das reações e a sua |
| `PUT /dicas/:id/reacao` | `{ reacao: "ajudou" \| "usar" \| "faco" \| null }`. Uma por pessoa |
| `POST /dicas` | `{ texto }`. Entra em análise |
| `DELETE /dicas/:id` | Retira a sua |
| `GET /mural` | Suas reações e sugestões |

A equipe decide em `GET /equipe/dicas` e `POST /equipe/dicas/:id/decisao`: `publicar` com `assunto`, ou `recusar`, com `motivo` se quiser (a pessoa lê). O nome de quem sugeriu nunca aparece.

## Vida

Desligada por `VIDA_LIGADA` em `config/regras.js`: as rotas respondem 404, e o que a pessoa guardou continua. Ligada, funciona assim:

`GET /api/v1/vida/hoje` traz o texto do dia, que muda à meia-noite de Brasília. `PATCH /api/v1/autonomo/vida` com `{ tipo, salvas }`: `frase`, `versiculo` ou `nada`.
