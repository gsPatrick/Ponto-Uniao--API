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

Chaves: `funcoes`, `regras`, `legal`, `cursos`, `dicas`, `frases`, `versiculos`, `assuntos`, `novidades`, `duvidas`, `emergencia`, `whatsapp`, `seguro`, `localCamiseta`. O valor anterior fica na auditoria. Curso que já existe não pode sair: a reserva depende dele.

```json
{ "valor": [{ "id": "f1", "text": "Um dia de cada vez." }] }
```

### Funções, regras e termos

Valem em até 5 segundos em todas as cópias da API, sem reiniciar.

| Chave | Cuidados |
|---|---|
| `funcoes` | `[{ id, nome, centavos, curso?, conquista?, ativa? }]`, a lista inteira. O valor novo só entra em missão nova. Função que existe não sai: use `ativa: false`. Com `curso: true`, o curso de mesmo id precisa existir antes. Não tem `DELETE` |
| `regras` | Todas as regras de `REGRAS_PADRAO` (`config/regras.js`), dentro dos limites de `equipe-regras.constants.js`. A resposta traz `textosACorrigir`: textos que ainda contam a regra antiga. Valem também para missões já marcadas, e a taxa da missão vale no próximo fechamento de fatura |
| `legal` | `{ versao, data, mudancas, textos }`. A versão precisa ser maior que a atual, sem partes entre `[[ ]]`. Todos precisam aceitar de novo. Não tem `DELETE`: publique outra versão |

Mudou uma regra citada nos termos? Publique também uma versão nova dos termos. A API avisa, mas não impede.

No código, leia as regras **dentro** da função: guardar em constante do arquivo congela o valor antigo.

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

`GET /api/v1/vida/hoje` traz o texto do dia, que muda à meia-noite de Brasília. `PATCH /api/v1/autonomo/vida` com `{ tipo, salvas }`: `frase`, `versiculo` ou `nada`.
