# Variáveis de ambiente

A API confere todas ao subir (`src/config/env.js`) e não sobe se algo estiver errado.

| Variável | Obrigatória | Padrão | Exemplo | Para quê |
|---|---|---|---|---|
| `NODE_ENV` | não | `development` | `production` | Ambiente. Em produção, os cookies só vão por https |
| `PORT` | não | `3333` | `3333` | Porta |
| `APP_API_PREFIX` | não | `/api` | `/api` | Começo de todos os endereços |
| `DATABASE_URL` | **sim** | | `postgres://usuario:senha@servidor:5432/banco` | Banco |
| `DATABASE_SSL` | não | `nao` | `sim` | Conexão cifrada com o banco |
| `DATABASE_POOL` | não | `10` | `10` | Conexões ao mesmo tempo. A API atende até o dobro disto de pedidos juntos; os outros esperam a vez |
| `PEDIDOS_JUNTOS` | não | `500` | `500` | Quantos pedidos podem esperar a vez. Acima disto, ou depois de 8 segundos, a resposta é 503 com o tempo para tentar de novo |
| `TAREFAS_NA_API` | não | `sim` | `sim` ou `nao` | `nao` tira a fila de dentro da API. Aí é obrigatório deixar `npm run fila` ligado ao lado: sem ele, nenhum e-mail, notificação ou repasse sai |
| `WEB_ORIGENS` | **sim, na prática** | vazio | `https://site.exemplo.com` | Sites que podem chamar a API, separados por vírgula. O primeiro entra no link do convite |
| `PROXIES` | não | `0` | `1` | Proxies confiáveis na frente. Errado, o limite de tentativas conta o endereço errado |
| `CHAVE_DADOS` | **sim** | | 32 bytes em base64 | Cifra CPF, chave Pix e arquivos. Dela sai também a chave dos convites de gestor. Trocar torna o antigo ilegível; o convite já enviado continua abrindo, mas a empresa só copia o endereço depois de reenviar |
| `CHAVE_BUSCA` | **sim** | | 32 bytes em base64 | Procura CPF sem abrir. Trocar solta os CPFs já usados |
| `CHAVES_DOMINIO` | **em produção** | `localhost` | `site.exemplo.com` | Domínio do Face ID e da digital. Trocar depois invalida todas as chaves |
| `CHAVES_ORIGENS` | não | `WEB_ORIGENS` | `https://site.exemplo.com` | De onde as chaves podem ser usadas, separados por vírgula. Aplicativo Android nativo entra como `android:apk-key-hash:...` |
| `ADMIN_EMAIL`, `ADMIN_SENHA` | não | vazio | — | O primeiro dono do painel. Vale só enquanto não há ninguém na equipe: depois não cria nem troca a senha. Senha com `#` vai entre aspas: sem elas, é gravada só até o `#`. Pode apagar as duas quando o acesso funcionar |
| `EMAIL_MODO` | não | `registro` | `smtp` | `registro` escreve no terminal; `smtp` manda de verdade; `caixa` guarda as mensagens em `/caixa-de-entrada`, para usar enquanto não há servidor de e-mail. Em `caixa`, entrar não pede código (nem da equipe, nem de quem ligou as duas etapas), porque a caixa abre com a mesma senha; em `smtp`, o código volta sozinho. Produção exige `smtp` ou `caixa` |
| `EMAIL_REMETENTE` | não | exemplo | `Ponto União <nao-responda@exemplo.com>` | Quem assina. Com `smtp`, precisa ser do seu domínio |
| `EMAIL_RESPOSTA` | não | vazio | `ajuda@exemplo.com` | Para onde vai quem responder |
| `SMTP_HOST` | com `smtp` | vazio | `smtp.exemplo.com` | Servidor de envio |
| `SMTP_PORTA` | não | `587` | `465` | 587 sobe para TLS, 465 já abre com TLS |
| `SMTP_USUARIO`, `SMTP_SENHA` | com `smtp` | vazio | | Segredo. Dispensa em `localhost` e em serviço da rede interna, com nome sem ponto (`projeto_email`) |
| `DKIM_CHAVE`, `DKIM_SELETOR` | não | vazio, `pu1` | | Assina os e-mails quando o servidor de envio é nosso: a chave privada em base64. A pública vai no DNS, em `pu1._domainkey` |
| `VAPID_PUBLICA`, `VAPID_PRIVADA` | não | vazio | par gerado por `npm run env:criar` | Notificação no celular. Sem elas, o envio fica desligado. Trocar obriga cada aparelho a ligar de novo |
| `VAPID_CONTATO` | com as chaves | vazio | `mailto:contato@exemplo.com` | Quem a Apple e o Google procuram se houver problema |
| `PAGAMENTOS_MODO` | sim, em produção | `simulado` | `simulado`, `manual` | `manual`: o dono recebe e paga pela conta dele e registra no painel. Produção recusa `simulado` |
| `PAGAMENTOS_SEGREDO` | não | derivado | 32 letras ou mais | Assinatura dos avisos do banco |
| `API_PUBLICA` | só para o modo automático | vazio | `https://…`, sem barra no fim | Onde esta API atende na internet. A Efí manda os avisos para cá. Vazio: o endereço não é cadastrado e o automático não liga |
| `ARQUIVOS_PASTA` | não | `./armazenamento` | `/dados/arquivos` | Onde ficam os arquivos cifrados, com `ARQUIVOS_MODO=local` |
| `ARQUIVOS_MODO` | não | `local` | `local`, `r2` | `r2` guarda no Cloudflare R2 e exige as quatro variáveis abaixo, ou a API não sobe |
| `R2_ACCOUNT_ID` | com `r2` | vazio | | Código da conta na Cloudflare |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | com `r2` | vazio | | Segredo. Token "Object Read & Write", só para o bucket do projeto |
| `R2_BUCKET_NAME` | com `r2` | vazio | `ponto-uniao-arquivos` | Bucket fechado, sem endereço público |
| `R2_ENDPOINT` | não | montado com a conta | | Só para bucket criado com jurisdição |
| `LOG_NIVEL` | não | `info` | `warn` | Quanto registrar |

Para gerar uma chave: `openssl rand -base64 32`.
