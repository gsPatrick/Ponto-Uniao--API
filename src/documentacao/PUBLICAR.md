# Publicar no Easypanel

Três serviços no mesmo projeto: **banco** (Postgres), **api** e **front**. Só o `front` precisa de domínio para o sistema funcionar: ele repassa os pedidos para a API por dentro.

Os exemplos usam o projeto `ponto-uniao`. O endereço interno de cada serviço é `<projeto>_<serviço>`.

## 1. banco
Serviço Postgres, versão 16 ou mais nova. Copie o endereço interno de conexão e ligue a cópia de segurança.

## 2. api
Repositório `Ponto-Uniao--API`, build por **Dockerfile**, porta **3333**.

```
DATABASE_URL=<endereço interno do banco>
WEB_ORIGENS=https://seudominio.com.br
PROXIES=1
CHAVE_DADOS=<gere uma>
CHAVE_BUSCA=<gere outra>
CHAVES_DOMINIO=seudominio.com.br
PAGAMENTOS_MODO=manual
EMAIL_MODO=smtp
EMAIL_REMETENTE=Ponto União <nao-responda@seudominio.com.br>
SMTP_HOST=
SMTP_PORTA=587
SMTP_USUARIO=
SMTP_SENHA=
VAPID_PUBLICA=
VAPID_PRIVADA=
VAPID_CONTATO=mailto:contato@seudominio.com.br
ARQUIVOS_MODO=r2
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
```

- Gere cada chave com `openssl rand -base64 32`. **Guarde `CHAVE_DADOS` e `CHAVE_BUSCA` fora do servidor:** sem elas, CPF, chave Pix e arquivos ficam ilegíveis para sempre.
- Com `ARQUIVOS_MODO=local`, monte um volume em `/dados/arquivos`. Sem ele, os arquivos somem a cada publicação.
- O banco é atualizado sozinho sempre que a API sobe.
- Domínio próprio para a API só é preciso quando a Efí for ligada. Aí preencha também `API_PUBLICA`.
- Saúde: `/api/health`.

## 3. front
Repositório `Ponto-Uniao--FRONT`, build por **Dockerfile**, porta **3000**, com o domínio.

O front não precisa de nenhuma variável: o endereço da API está em `next.config.mjs`. Para usar outro, como o interno do Easypanel, preencha `API_URL` e publique de novo.

## 4. Primeiro acesso do dono
Preencha `ADMIN_EMAIL` e `ADMIN_SENHA` antes de subir com o banco vazio: a API cria o dono sozinha, e o painel pergunta o resto no primeiro acesso. Para criar depois, no terminal do serviço `api`:

```
npm run equipe:criar -- email@dominio.com
npm run equipe:dono -- email@dominio.com
```

O código de entrada chega por e-mail, então o SMTP precisa estar funcionando. Enquanto não houver um, use `EMAIL_MODO=caixa`: as mensagens ficam em `/caixa-de-entrada`, no site, e cada pessoa abre com a senha da própria conta. Ao trocar para `smtp`, a página se desliga sozinha. Para testar: `npm run email:teste -- email@dominio.com` e `npm run arquivos:teste`.

## E-mail por servidor próprio
Um serviço `boky/postfix` ao lado da API, no mesmo projeto, sem porta aberta nem domínio, com `ALLOWED_SENDER_DOMAINS=<domínio>`, `POSTFIX_myhostname=mail.<domínio>` e `POSTFIX_inet_protocols=ipv4`. Na API, `SMTP_HOST` é o nome interno do serviço, porta 587, sem usuário nem senha, e `DKIM_CHAVE` assina. No DNS: `A mail`, `MX`, SPF com o IP, `pu1._domainkey` e DMARC. O reverso (PTR) do IP aponta para `mail.<domínio>`.

## Demonstração
Enche um banco **vazio** com lojas e pessoas inventadas, para mostrar o sistema funcionando. Rode com as mesmas variáveis da API, senão os documentos não abrem.
```
ADMIN_EMAIL=... ADMIN_SENHA=... DEMO_SENHA=... npm run demo:semear
```
Para apagar tudo e começar de verdade, só com a conta do dono:
```
CONFIRMO=apagar-tudo npm run demo:apagar
```
Não tem volta. Reinicie a API depois.
