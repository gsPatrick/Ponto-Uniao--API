# Acesso

Endereços a partir de `/api/v1`. A sessão vai em cookie `HttpOnly`, um por área (`ponto_autonomo`, `ponto_empresa`, `ponto_equipe`), e também aceita `Authorization: Bearer`. Com as duas áreas abertas, a tela manda `X-Area: autonomo` ou `X-Area: empresa`.

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /acesso/cpf` | `cpf` | `{ livre: true }` |
| `POST /acesso/cnpj` | `cnpj` | dados da Receita, sem sócios |
| `POST /acesso/cadastro` | `tipo`, `nome?`, `email`, `senha`, `cpf` ou `cnpj`, `aceite` | `201 { reenviarEm }` |
| `POST /acesso/codigo` | `email`, `uso`, `tipo?` | `{ reenviarEm }` |
| `POST /acesso/codigo/conferir` | `email`, `uso`, `code`, `tipo?` | conta, ou `{ permissao }` se `uso` for `senha` |
| `POST /acesso/entrar` | `email`, `senha`, `tipo?` | conta, `{ confirmarEmail }`, `{ duasEtapas }` ou `{ escolher: ["autonomo", "empresa"] }` |
| `POST /acesso/senha` | `permissao`, `senha` | `204` |
| `POST /acesso/sair` | | `204` |
| `GET /acesso/eu` | | conta |
| `GET /cep/:cep` · `GET /cnpj/:cnpj` | | endereço ou empresa |

`uso` é `cadastro`, `senha` ou `duasEtapas`.

```json
{ "tipo": "autonomo", "email": "ana@exemplo.com", "situacao": "ativa", "motivo": "", "conta": "ativa", "contaMotivo": "", "nome": "", "destino": "cadastro", "cadastro": "dados" }
```

- `conta` e `contaMotivo` valem para a tela: na empresa, é a situação dela (`ativa`, `bloqueada` ou `desativada`). `situacao` é só a da pessoa.
- `escolher`: o mesmo e-mail e a mesma senha abrem as duas contas. Repita o pedido com `tipo`.

## Validação (Zod)

- `senha`: 8 a 200 caracteres. `code`: seis números. `aceite`: a versão atual dos termos.
- CPF e CNPJ conferem os dígitos; o CNPJ aceita o formato novo, com letras.
- Campo que não existe no schema é recusado.

## Regras

- CPF, CNPJ e e-mail só ficam presos à conta **depois** do código. Se dois tentarem, vale quem confirmar primeiro.
- O código de cadastro e o de duas etapas só valem no navegador que os pediu.
- Sem o cookie de quem começou, o código responde `codigo-incorreto` e não gasta tentativa.
- Código vale 10 minutos e cinco tentativas. Reenviar espera 30 segundos.
- Senha nova encerra todas as sessões. Sessão vence com 90 dias sem uso; a da equipe, bem antes.
- Conta desativada e empresa bloqueada entram: é por dentro que pagam ou pedem revisão. Para um cadastro novo, o CPF ou CNPJ responde `cpf-ocupado` ou `cnpj-ocupado`.
- `conta-suspensa`: pediu para sair enquanto estava suspensa ou desativada. Não entra (403) nem cadastra de novo (409).
- `sem-empresa`: gestor que foi removido. A conta existe, mas não há área para abrir.
- Esqueci a senha responde igual, exista ou não a conta.

## Login único

O mesmo `POST /acesso/entrar` serve para todos, e o papel da conta decide a área.

1. `entrar` com `{ email, senha }`. A equipe recebe sempre `{ duasEtapas: true }`, igual a qualquer conta com duas etapas.
2. `codigo/conferir` com `uso: "duasEtapas"`. Só aqui a resposta traz `tipo: "equipe"` e `destino: "area"`, com o cookie `ponto_equipe`. A tela chama essa área de "admin".

- Antes do código, conta da equipe, conta de outra área e conta que não existe respondem igual, e a senha é conferida uma vez por área, exista ou não a conta.
- **Mesmo e-mail e mesma senha na equipe e em outra área:** sem `tipo`, a entrada é a da equipe, com o código. A outra área abre com `tipo: "autonomo"` ou `"empresa"`. `escolher` nunca traz `equipe`. Com senhas diferentes, a senha decide.
- **Tentativas:** 10 por e-mail a cada 15 minutos, e 30 por endereço. O navegador que já entrou tem uma conta só dele, de 8 (cookie `ponto_aparelho`, assinado e preso ao e-mail): quem erra de fora não tranca a pessoa.
- **Códigos:** até 8 por hora em cada uso. Pedir senha nova muitas vezes não impede a entrada.
- **Senha nova:** prazo e tentativas contam pelo e-mail, tenha conta ou não. Não abre sessão: a equipe ainda passa pelo código.
- **Sessão da equipe:** regra `SESSAO_EQUIPE_H` (12 horas sem uso, de 1 a 72, só o dono troca, com a senha) e teto fixo de 7 dias desde a entrada. `sessoes.tipo` guarda a área em que ela foi aberta: conta que muda de papel precisa entrar de novo.
- **Auditoria da equipe:** `acesso.entrar`, `acesso.falhou` (com a etapa), `acesso.limite`, `acesso.senha-trocada` e `acesso.sair`. Nunca a senha nem o código.
- O e-mail de acesso novo da equipe não desliga.
- `tipo: "equipe"` continua aceito, com as mesmas proteções: o front ainda manda quando já sabe que a área é a do admin. `admin` não existe na API.
- **Passkey:** vale no mesmo login, sem código, porque já são duas provas. `tipo: "equipe"` só vem depois de conferida.

## Erros comuns

`cpf-ocupado`, `cnpj-ocupado`, `email-ocupado` (409) · `codigo-incorreto` (400) · `codigo-venceu`, `permissao-venceu` (410) · `senha-incorreta` (401) · `conta-suspensa` (403 ao entrar, 409 ao cadastrar) · `sem-empresa` (403) · `empresa-inativa` (422) · 429 com `Retry-After`.
