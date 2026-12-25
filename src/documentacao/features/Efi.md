# Efí: o gateway de pagamento

A Efí recebe as recargas e envia os Pix quando o modo automático está ligado. **Ele nasce desligado.** Só um dono liga, com senha, e só quando não falta nada. O modo manual continua igual. O plano completo está em `Maturacao/17-modo-financeiro.md`.

Nada foi testado com a Efí de verdade. Os testes usam uma Efí falsa (`test/apoio/efi-falsa.js`).

## Passo a passo do dono

### 1. Virar dono, uma vez
Quem cuida do servidor roda:
```bash
npm run equipe:dono -- pessoa@exemplo.com
```
A conta da equipe precisa existir antes (`npm run equipe:criar`). Depois, um dono escolhe outros pelo painel. Tenha pelo menos dois: se o único perder a conta, só quem tem acesso ao servidor resolve.

### 2. Criar a aplicação na Efí
1. Entre na conta da Efí, em **API**, e crie uma aplicação com a **API Pix**.
2. Marque estas permissões, em teste e em produção:

| Permissão | Para quê |
|---|---|
| `cob.write`, `cob.read` | Criar e consultar a recarga |
| `pix.read` | Consultar o que entrou |
| `pix.send`, `gn.pix.send.read` | Enviar e consultar o Pix das pessoas |
| `webhook.write`, `webhook.read` | Cadastrar o endereço dos avisos |
| `gn.balance.read` | Ler o saldo |

Não marque outras. Devolver recarga pela API pediria também `pix.write`, e isso ainda não existe aqui.

3. Copie o **Client ID** e o **Client Secret** de cada ambiente.
4. Em **Meus certificados**, crie um para cada ambiente e baixe o `.p12`. **A Efí só deixa baixar na hora em que ele é criado.** Ele costuma vir sem senha.
5. Tenha uma **chave Pix** nesta conta. Prefira a aleatória.
6. Peça à Efí o aumento do limite de envio. Ele começa muito baixo: o exemplo da página dela é R$ 1,00 por dia.

Guarde o certificado e o Client Secret em um cofre de senhas. Nunca mande por e-mail ou WhatsApp.

### 3. Cadastrar e testar
1. Grave a credencial. Ela entra como rascunho.
2. Teste a conexão. Antes, confirme que leu o aviso sobre o código de R$ 0,01. Cada item diz o que está certo ou o que corrigir.
3. Ponha para valer. O teste precisa ter dado certo nas últimas 24 horas (regra `GATEWAY_TESTE_VALE_H`, até 7 dias). **Isso não liga o automático.**

O teste não move dinheiro. Para saber se a chave Pix é da conta, ele cria um código de R$ 0,01 e cancela em seguida. Esse código aparece no histórico da Efí.

### 4. Ligar o automático
1. No servidor, preencha `API_PUBLICA`. É para esse endereço que a Efí manda os avisos.
2. Ponha a credencial para valer. O endereço dos avisos é cadastrado na mesma hora. Falhou: `POST /gateway/credenciais/:id/avisos` tenta de novo.
3. Registre o ok por escrito do advogado, do contador e da Efí em `POST /gateway/pareceres`.
4. `GET /gateway` mostra em `falta` o que ainda impede. Vazio, troque a regra `MODO_FINANCEIRO` para `automatico`.

| Item | O que precisa |
|---|---|
| `credencial`, `certificado`, `teste` | Uma valendo, no prazo, com teste recente que deu certo |
| `avisos` | Pelo menos um aviso da Efí já chegou |
| `comissao` | A chave Pix que recebe a comissão (`chaveComissao` na credencial) |
| `fatura` | `FATURA_LIGADA` desligada |
| `parecer` | O último parecer de cada um dos três é "sim" |

**Voltar para o manual** pede só a senha e o motivo, a qualquer hora.

Oito senhas erradas em 15 minutos travam por pessoa. A certa não gasta tentativa, e também não apaga os erros.

### 5. Trocar o certificado
Todo dono recebe um e-mail 30, 15, 7 e 1 dia antes de vencer, e quando vence. Grave outra credencial apontando a de agora em `base` e mande só o certificado novo. Teste e ponha para valer. A de antes lê avisos por mais 30 dias e depois é apagada. Os dias do aviso e o prazo da antiga são regras (`GATEWAY_AVISA_DIAS`, `GATEWAY_ANTIGA_DIAS`), só do dono.

### 6. Se vazou
1. Desligue a credencial aqui. Os valores são apagados do banco na hora.
2. Apague o certificado e a aplicação no painel da Efí. **Só isso impede o uso por quem copiou.**
3. Crie outra e cadastre.

## Situações da credencial

`rascunho` → `ativa` → `antiga` → `desligada`. Só uma pode estar ativa. O que foi gravado não muda: trocar é gravar outra. Só a reserva muda no lugar.

## Como a API protege

- **Cifra:** AES-256-GCM com `CHAVE_DADOS`. Quem leva só a cópia do banco não abre. Quem tem a chave abre: ela nunca fica junto da cópia.
- **Só entrada:** nenhuma rota devolve o valor. Aparecem os quatro últimos caracteres.
- **Senha de novo** em toda mudança, auditoria sem os valores e e-mail para todos os donos.
- **Erro da Efí** vira um código curto. O corpo, o endereço e os cabeçalhos não vão para o log. `seguranca/segredo-no-log` percorre os erros e procura cada segredo no que foi escrito.
- **Ambiente:** credencial de teste não vale em produção, nem o contrário. Teste automático nunca chega à Efí.

## Nunca pagar duas vezes

- O `idEnvio` sai do nosso registro: uma letra, o uuid sem traços e o número da tentativa. O mesmo Pix dá sempre o mesmo id, e a Efí recusa o repetido.
- Queda, demora ou erro 5xx: o Pix continua "enviando". Consulte antes de repetir, sempre com o mesmo id.
- Só vira "falhou" quando a Efí diz `NAO_REALIZADO`, ou quando a chave da pessoa não existe ou não é dela e a consulta confirma que nada saiu.
- Falta de saldo, limite ou bloqueio da nossa conta não vira falha da pessoa.

## Avisos

O aviso só diz para onde olhar. `lerAviso` confere o segredo do endereço e devolve ids. O valor e a situação vêm sempre da consulta.

Endereço: `POST /v1/pagamentos/aviso/:credencial/:segredo`, com ou sem `/pix` no fim. A resposta é sempre rápida: o aviso fica guardado, e a tarefa `avisos-do-gateway` consulta a Efí. Repetido ou fora de ordem, o crédito é um só. Aviso perdido: a conferência de cinco em cinco minutos acha.

## O que nasce num modo termina nele

- Cada recarga, missão, ganho e Pix grava o modo. A troca não mexe em nenhum registro.
- O saldo da unidade tem duas partes. A missão sai inteira de uma, a antiga primeiro. A empresa vê a soma.
- Voltou para o manual com Pix no ar: ele termina pela Efí.
- **Passar o saldo antigo** (`/gateway/passagem`): a equipe manda o dinheiro para a conta da Efí, e o dono confirma o total. Só passa se a conta cobrir tudo o que deve, a reserva, a comissão e as recargas que ainda não entraram.

## Saída

- Os Pix da semana abrem todos e saem um a um. A antecipação com prazo mais perto vai antes.
- **Limite no meio:** duas pessoas diferentes recusadas em seguida, ou acesso negado, param a saída. Cada dono recebe um e-mail, e um Pix só é tentado a cada `SAIDA_TENTA_MIN`. O resto espera com o mesmo id.
- **Certificado vencido ou credencial desligada:** nada sai, e o valor de cada pessoa fica guardado. Com uma credencial nova da mesma conta, a fila anda sozinha.
- **Chave trocada há pouco:** espera a equipe, também no automático (`/dinheiro/repasses/:id/soltar`).
- **A equipe assume um Pix** (`/dinheiro/repasses/:id/assumir`): só o dono, com senha e motivo.
- A data do pagamento é a que a Efí informa.

## Comissão e conferência

- Todo dia às 8h, a conta da Efí é comparada com o que é das empresas e das pessoas. Faltou: e-mail para os donos, e a comissão não sai. Os Pix das pessoas continuam.
- A comissão sai uma vez por semana, às 10h, depois de todos os Pix das pessoas. Não deu, tenta no dia seguinte. `POST /gateway/comissoes` pede na hora.
- Conta só missão com as horas confirmadas pela loja. Falta e missão cancelada não entram. Valor corrigido depois desconta da comissão seguinte.
- Sai no máximo o que sobra depois da reserva. Por isso a tarifa da Efí sai da comissão, e nunca da empresa ou da pessoa.

## Pix que voltou depois de pago

O valor volta para a pessoa receber, sai de "Recebido", e ela é avisada para conferir a chave.

| Como chega | O que acontece |
|---|---|
| Aviso da Efí, e a consulta mostra o valor | Registra sozinho, uma vez |
| Aviso da Efí, e a consulta não mostra o valor | Nada muda. Os donos recebem um e-mail, e o Pix fica com `conferirDevolucao` |
| Nenhum aviso | `pix-devolvidos` consulta os pagos: todo dia na primeira semana, depois uma vez por semana, até 90 dias |
| A equipe viu no extrato | `POST /dinheiro/repasses/:id/devolvido`, com motivo, em qualquer modo |

- Conta sempre o total que já voltou. Aviso, consulta e equipe dizendo o mesmo não somam.
- **Uma parte:** o Pix fica com o que a pessoa recebeu, e o resto vira outro valor a receber da mesma missão.
- **Taxa da antecipação:** voltou tudo, volta toda, como no manual. Voltou uma parte, volta na proporção.
- Enquanto há devolução para a equipe registrar, a comissão e a passagem de saldo esperam.
- Comissão devolvida: não é registrada sozinha. Aparece em `aMais`, na conferência.

**Falta provar com a conta de verdade:** a documentação da Efí cita o aviso `DEVOLUCAO_RECEBIDA`, mas não mostra o formato, nem diz se a consulta do Pix enviado traz `devolucoes`. Se vier diferente, o aviso pode não ser reconhecido, e a equipe registra à mão. No ambiente de teste da Efí, um Pix de R$ 4,00 volta em duas partes de R$ 2,00, e um de R$ 5,00 volta inteiro.

## Devolver uma recarga

A API não envia. O caminho é da equipe:

1. Veja em `/dinheiro/movimentos` quanto da recarga ainda pode ser corrigido (`corrigivel`).
2. Registre a correção: `POST /dinheiro/movimentos/:id/corrigir`, com valor e motivo. A empresa vê o motivo. 409 `sem-fundo` quer dizer que ela já usou parte.
3. Devolva o mesmo valor no aplicativo da Efí, a partir do Pix recebido.
4. Olhe `GET /gateway/conferencia`: `falta` e `aMais` voltam ao que eram.

A correção vem antes para a empresa não gastar o que está voltando. Entre os passos 2 e 3, o valor aparece em `aMais`. Devolveu sem corrigir: aparece em `falta`, e os donos recebem o e-mail da conferência.

## Ainda não existe

- `COBRANCA_TAXA` "desconto_trabalhador" e `TARIFA_GATEWAY` "empresa": recusadas até o advogado responder.

## Certificado em formato antigo

Se aparecer "formato antigo", converta no computador de quem baixou:
```bash
openssl pkcs12 -legacy -in antigo.p12 -nodes -out tudo.pem
openssl pkcs12 -export -in tudo.pem -out novo.p12
rm tudo.pem
```
`tudo.pem` tem a chave aberta. Apague logo.
