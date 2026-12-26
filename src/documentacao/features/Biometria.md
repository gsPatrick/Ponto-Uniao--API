# Biometria: Face ID, Touch ID e digital

Entrar sem senha usando chaves de acesso (passkeys, padrão WebAuthn). O aparelho confere o rosto ou a digital e devolve uma assinatura; **nenhum dado do corpo chega à API**. O banco guarda só a chave pública (`chaves_acesso`). A biblioteca fica isolada em `src/providers/chaves`.

## Rotas

| Rota | Sessão | O que faz |
|---|---|---|
| `POST /v1/acesso/biometria/opcoes` | não | Pergunta para entrar: `{ desafio, opcoes }` |
| `POST /v1/acesso/biometria` | não | `{ desafio, resposta, tipo? }`. Abre a sessão e responde como `/acesso/entrar` |
| `GET /v1/conta/biometria` | sim | Aparelhos ligados |
| `POST /v1/conta/biometria/opcoes` | sim | `{ senha?, nome? }`. Pergunta para ligar um aparelho |
| `POST /v1/conta/biometria` | sim | `{ desafio, resposta }`. Liga, avisa por e-mail e registra na auditoria |
| `DELETE /v1/conta/biometria/:id` | sim | `{ senha? }`. Remove |
| `POST /v1/conta/biometria/confirmar/opcoes` e `/confirmar` | sim | Confirma a pessoa e devolve `{ senha }`: um passe de uso único, por 5 minutos, aceito em toda rota que pede `senha` |

`resposta` é o que `startRegistration` e `startAuthentication` devolvem (`@simplewebauthn/browser`).

## Regras
- Rosto ou digital são obrigatórios em toda conferência. Por isso dispensa o código das duas etapas.
- Cada pergunta vale uma vez, por 10 minutos.
- `senha` só é pedida para ligar ou remover quando o login tem mais de 10 minutos (`confirme-senha`).
- Até 10 aparelhos por conta. A mesma pessoa pode ter chave de autônomo e de empresa.
- Sem `tipo`, o papel da conta decide a área, inclusive a da equipe. A área só aparece depois da passkey conferida; passkey da equipe pedida em outra área responde `chave-recusada`, como qualquer falha.

## Erros comuns

| Código | Status | Quando |
|---|---|---|
| `desafio-venceu` | 410 | Pergunta velha, repetida ou de outra conta |
| `chave-recusada` | 401 / 400 | Assinatura, site ou conferência errados |
| `chave-removida` | 401 | A chave não existe mais; o front tira do aparelho |
| `outra-area` | 422 | Conta de empresa no aplicativo do autônomo, ou o contrário |
| `confirme-senha` | 422 | Login antigo |

## Antes de publicar
- `CHAVES_DOMINIO` é o domínio do site. **Trocar depois invalida todas as chaves**: defina antes do primeiro usuário.
- Só funciona em https (ou `localhost`).
- Aplicativos das lojas usam as mesmas chaves, mas precisam de `/.well-known/apple-app-site-association` (`webcredentials`, com o Team ID) e `/.well-known/assetlinks.json` no site, e da origem do Android em `CHAVES_ORIGENS`.
