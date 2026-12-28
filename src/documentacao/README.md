# API do Ponto União

Comece por aqui.

| Documento | Para quê |
|---|---|
| [ONBOARDING.md](ONBOARDING.md) | Rodar no seu computador, migrar o banco, criar a primeira conta |
| [PUBLICAR.md](PUBLICAR.md) | Publicar no Easypanel, com as variáveis de cada serviço |
| [ENV_REFERENCE.md](ENV_REFERENCE.md) | Cada variável de ambiente |
| [Travas.md](Travas.md) | A ordem das travas do banco, para duas ações não se prenderem |
| [Registo_Migracoes.md](Registo_Migracoes.md) | O que cada migração mudou |
| [features/Acesso.md](features/Acesso.md) | Criar conta, código, entrar, senha, sair, CEP e CNPJ |
| [features/Filas.md](features/Filas.md) | Filas, envios em massa, pico e o que fica na memória |
| [features/Efi.md](features/Efi.md) | O gateway de pagamento: credenciais, certificado e o passo a passo do dono |
| [features/Conta.md](features/Conta.md) | Preferências, aparelhos, duas etapas, contato |
| [features/Cadastro.md](features/Cadastro.md) | Cadastro completo, arquivos, convites e análise da equipe |
| [features/Biometria.md](features/Biometria.md) | Entrar e confirmar com Face ID, Touch ID ou digital |

O mapa completo, com o que ainda vai ser construído, fica em `Maturacao/11-api-mapeamento.md`. A regra dele vale aqui: se algo do front não couber, muda a API, não o front.

## Como um pedido anda

`routes → validação Zod → controller → service → provider`

- **routes**: endereço, quem pode entrar, limite de tentativas e schema.
- **controller**: só HTTP. Lê `req.valido`, nunca `req.body` (menos em arquivo, que é conteúdo bruto).
- **service**: regra e transação. Um arquivo por assunto.
- **provider**: único lugar que fala com sistema de fora.

## Módulos

| Módulo | API | Front ligado |
|---|---|---|
| 1. Acesso, conta, biometria, arquivos | pronta | acesso e biometria |
| 2. Cadastro, convites, análise da equipe | pronta | não |
| 3. Missões, suspensão, modelos, pessoas | pronta | não |
| 4. Avisos, tela ao vivo, 23 tarefas automáticas | pronta | não |
| 5. Ganhos, Pix, faturas, saldo | pronta, com pagamento **simulado** | não |
| 6. Perfil, fotos, reputação, cursos, conta da empresa | pronta | não |
| 7. Suporte, documentos, LGPD, termos, comunidade, conteúdo | pronta | não |
| 8. Abertura de cada área: `GET /v1/autonomo/base` e `/v1/empresa/base` | pronta | não |
| 9. Painel da equipe: números, filas e todas as missões | pronta | não |
| 10. Funções, regras e termos trocados pela equipe; fatura e comprovante em PDF | pronta | não |

A base responde 304 a quem já tem a versão atual (`If-None-Match`). Ainda não há `?desde=`, que traria só o que mudou.

**Ainda não é real:** pagamento e antivírus dos arquivos. A distância é em linha reta, pelo CEP: veja `features/Distancia.md`. Sair e encerrar: `features/Encerramento.md`. E-mails por SMTP, desligados até preencher `SMTP_*`: `features/Emails.md`.

## Erros

Sempre no mesmo formato. `error` não muda e serve para o código; `message` é o texto que a tela mostra; `campo` diz qual campo marcar.

```json
{ "error": "cpf-ocupado", "message": "Este CPF já tem conta.", "campo": "cpf" }
```

| Status | Quando |
|---|---|
| 400 | Dado inválido |
| 401 | Sem sessão, ou senha incorreta ao entrar |
| 403 | Sem permissão, conta desativada ou pedido vindo de outro site |
| 404 | Não existe, ou não é seu |
| 409 | Conflito: já tem conta, já foi usado |
| 410 | Venceu |
| 413 | Arquivo grande demais |
| 422 | A regra não deixa |
| 429 | Muitas tentativas; veja `Retry-After` |
| 502 | Serviço de fora não respondeu |
