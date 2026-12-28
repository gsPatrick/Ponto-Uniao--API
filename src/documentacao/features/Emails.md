# E-mails

- **Templates:** `src/templates/email/<nome>.html`, um por assunto. `_base.html` é a moldura (logo, animação, rodapé, modo escuro).
- **Montagem:** `src/utils/email-html.js`, `montarEmail(nome, dados)` devolve `{ assunto, texto, html }`. O texto puro nasce do mesmo arquivo.
- **Textos:** `src/config/conteudo/emails.js` tem os iniciais, e a equipe troca pela chave `emails`. Veja "Textos editáveis".
- **Ver todos:** `npm run emails` e abra `previa-emails/index.html`. O front precisa estar no ar, porque as imagens vêm dele.
- **Mandar:** `mandarEmail(para, modelo, dados, { valeMin })` ou `tentarEmail(...)` (nunca lança), em `features/emails/emails.service.js`. Sempre depois da transação.

## Envio por SMTP
1. No `.env`: `EMAIL_MODO=smtp`, `EMAIL_REMETENTE` com o seu domínio, `SMTP_HOST`, `SMTP_PORTA`, `SMTP_USUARIO` e `SMTP_SENHA`.
2. `npm run email:teste -- voce@site.com` confere a senha e manda um exemplo. No fim, ponha o nome de um modelo ou `todos`.
3. No DNS do domínio: **SPF** e **DKIM** (o serviço de e-mail dá os dois valores) e **DMARC**. Sem eles, vai para o spam.

Porta 587 sobe para TLS e 465 já abre com TLS. Fora da própria máquina, sem TLS a API não manda nem a senha.
Com o site em `localhost`, as imagens vão dentro do e-mail; publicado, elas vêm do site.

## Fila
O e-mail entra cifrado na tabela `emails` e a fila manda em seguida, sem a tela esperar: veja [Filas](Filas.md). O código passa na frente dos outros. Se falhar, tenta de novo em 15 s, 1 min, 5 min, 30 min, 2 h e 6 h.
- Código vale só o tempo dele: vencido, não sai. Os outros valem 3 dias; o convite, o prazo do convite.
- Endereço recusado (5xx no destino) não é tentado de novo.
- Quando sai ou desiste, o conteúdo é apagado. O registro (modelo, situação, tentativas) fica 30 dias.
- Os avisos (`aviso`, `avisos-juntos`, `fatura-lembrete`) usam a fila deles, em `Avisos.md`.
- Raro, mas possível: se o servidor aceitar e a conexão cair antes da resposta, o mesmo e-mail pode chegar duas vezes.

Para ver o que falhou: `SELECT modelo, situacao, tentativas, erro, atualizado_em FROM emails WHERE situacao = 'falhou' ORDER BY atualizado_em DESC;`

## Textos editáveis
Assunto, prévia, título, parágrafos, nomes das linhas, botão, motivo e rodapé de cada e-mail são da equipe, em `PUT /v1/equipe/conteudos/emails`, com versão, motivo e histórico. Quem assina é a chave `remetente`. Prévia e teste em `/v1/equipe/emails`.

- **O que não se troca:** o desenho, o destino do botão, o código, o valor e o motivo. Eles são do template, e por isso nenhuma edição tira o código de acesso nem o link de senha. E-mail não tem botão de desligar.
- **{dados}:** cada texto aceita só os da lista dele, e alguns são obrigatórios (`pede`), como `{minutos}` na validade do código. `{codigo}` não é aceito em lugar nenhum: iria parar no assunto, à vista na tela bloqueada.
- **Recusa:** HTML, palavra que acusa ("fraude", "golpe", "falsificado") e a taxa da empresa escrita à mão.
- **Vazio:** o parágrafo que pode ficar vazio some. Os contatos do painel entram no rodapé, e a linha some sem nenhum.
- **Fila:** o e-mail sai com o texto e a assinatura da versão em que nasceu (`conteudo_versao`, em `emails` e `entregas`). O contato é sempre o de agora.
- **Rede de proteção:** texto guardado que não serve dá lugar ao inicial, e o e-mail sai.

## Escrever um template
No topo, um comentário com `cena`, `cor` (`azul`, `laranja`, `claro` ou `area`) e, se a pessoa pode desligar, `avisos: sim`. Nenhum texto vai no template: use `[[campo]]` e escreva o texto em `config/conteudo/emails.js`. `[[campo empresa]]` põe `{empresa}` em negrito. Depois, grave os iniciais com `gravarInicial` em uma migração nova.

Etiquetas: `<h1>`, `<p>`, `<p class="menor">`, `<valor>`, `<codigo>`, `<nota>`, `<linhas><linha nome="">`, `<lista><item>`, `<assunto titulo="">`, `<botao href="">`.
Dados: `{{x}}`, `{{#x}}…{{/x}}` (se houver, ou repete lista), `{{^x}}…{{/x}}` (se não houver). Todo valor é escapado.

## Cenas
GIFs em `public/email/` do front: `encaixe`, `codigo`, `alerta`, `convite`, `saiu`, `ajuste`, `passa`, `fatura`, nas três cores. O primeiro quadro é igual ao último: quem não vê animação vê o desenho pronto.

## Regras
- Código nunca vai no assunto nem na prévia, e o e-mail de código não tem botão de entrar.
- Cada e-mail abaixo de 102 KB, senão o Gmail corta.
- Dado que falta é erro: o e-mail não sai com buraco.
