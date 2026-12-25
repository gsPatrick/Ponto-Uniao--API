# Documentos, termos, LGPD e exclusão

## Situações

Documento: `falta → analise → ok`. Recusar volta para `falta`, com motivo e prazo. Em `docPedido`, `recusado: true` e `enviado` separam a recusa de um pedido que ainda não teve envio.

## Documentos (`/api/v1/documentos`, com sessão)

| Rota | Para quê |
|---|---|
| `GET /` | Enviados, pedido da equipe (`docPedido`), comprovantes e termos |
| `POST /:id` | Prepara o envio: devolve `{ id, enviarPara }` |
| `POST /:id/confirmar` | `{ arquivo }`. Manda para análise |
| `{ trocar: true }` nos dois | "Enviar outro": aceita documento em análise ou aprovado, que volta para a equipe |
| `GET /:id/arquivo?parte=` | Abre o que foi enviado |

Autônomo: `identidade`, `selfie`, `endereco`, `alimentos`. Empresa: `contrato-social`, `responsavel`, `procuracao`, só com o Responsável; o Financeiro vê só a cobrança.

### Exigido, opcional ou desligado
Na chave `documentos` do painel, para cada documento da pessoa e da empresa. Vale para quem começar o cadastro depois: quem está no meio segue a lista do dia em que começou, e quem já foi aprovado não perde nada. Sempre exigidos, com o motivo em `SEMPRE_EXIGIDOS`: documento com foto e selfie. A idade mínima não muda no painel. A procuração pode ser opcional, mas não desligada. A prévia diz o que deixa de ser conferido.

**Pedir a todos** (`/v1/equipe/documentos/para-todos`) é outra escolha, com prazo obrigatório. A tarefa `documentos-para-todos` pede aos poucos a quem está ativo e ainda não tem o documento; na empresa, a um Responsável. Cada um recebe o aviso `documento-pedido-prazo`, e o lembrete perto do prazo. Passado o prazo, ninguém é bloqueado.

### Trocar um documento aprovado

- Volta para `analise` e para de valer na hora. Reserva já feita não cai.
- O aprovado fica guardado em `documentos.anteriores` até a equipe aprovar outro. A fila da equipe traz `anteriores: [{ id, papel, tipo, endereco }]` para comparar.
- Aprovado o novo, o anterior sai do banco e do disco. As fotos do cadastro ficam.
- Recusado por erro de envio (`ilegivel`, `arquivo-errado`, `incompleto`), o anterior volta a valer com as datas dele, e o motivo vai em `settings.recusados`.
- Recusado por suspeita (`suspeita`, `adulterado`), não volta. A `nota` da equipe é obrigatória, e a pessoa lê um texto neutro.
- No autônomo, a suspeita abre um alerta (`features/alertas`), que trava reservas novas pela regra `FRAUDE_BLOQUEIA_CONTA`. Até a equipe limpar, o documento não aceita outro envio (`fale-com-suporte`), e `docPedido.suporte` avisa a tela.
- Limpar o alerta devolve o aprovado de antes, ou, com `aceitar`, faz valer o arquivo novo.
- Na empresa, o mesmo alerta trava publicações novas da empresa inteira, pela regra `FRAUDE_BLOQUEIA_EMPRESA`. Veja `Missoes-Empresa.md`.
- A procuração não volta por erro de envio nem ao limpar o alerta: pode ter vencido ou sido revogada. Quais documentos voltam está só em `voltaAValer`, em `config/conteudo/documentos.js`.
- Sem procuração valendo, o procurador não publica. Veja `Missoes-Empresa.md`.
- Arquivo com alerta aberto ou confirmado não sai com a exclusão da conta. Veja `Encerramento.md`.
- Hoje a procuração não libera nada: `empresas.procuracao` só diz se houve uma no cadastro. Sem ela valendo, o documento fica `falta` e é pedido de novo, e o acesso do gestor não muda.
- Se foi a equipe que pediu outro, o anterior já não valia e não volta, seja qual for o motivo.
- Trocar de novo antes da resposta compara sempre com o último aprovado.

`documentoValendo({ conta, gestor }, tipo, transaction)`, em `documentos.service.js`, diz se o documento vale agora. Use em ação nova, dentro da transação dela.

**Equipe:** `GET /equipe/documentos?situacao=analise|pedidos`, `POST /equipe/contas/:id/documentos` e `POST /equipe/documentos/:id/decisao`.

```json
{ "decisao": "recusar", "arquivo": "id do que foi aberto", "recusa": "ilegivel", "motivo": "Falta ver o número da casa.", "ate": "2027-01-10" }
```

`arquivo` é opcional, mas a tela deve mandar: se a pessoa trocou o arquivo enquanto a equipe olhava, responde 409 `arquivo-trocado` em vez de aprovar o que ninguém viu.

## Termos (`/api/v1/termos`)

`mudancas` traz só o que veio depois da versão aceita: quem aceitou a `0.2` e viu uma regra mudar lê só a regra. `GET /aceites/:id` mostra o texto como estava no dia daquele aceite, com a empresa e as regras do dia e o contato de agora; `exato: false` quando a versão é de antes do histórico. `GET /` diz `falta`, `aceite`, `aceites` e o que mudou. `POST /aceite` com `{ versao }`: só a versão atual. Na empresa, o Responsável aceita por todos. A base da área traz `settings.termos` `{ versao, data, mudancas }`: a tela compara com `aceite` sem outra chamada.

## LGPD (`/api/v1/lgpd`)

| Rota | Para quê |
|---|---|
| `GET /copia` | Arquivo com os dados da pessoa. Cinco por hora |
| `GET` e `POST /pedidos` | `{ tipo, texto }`. Prazo de resposta em `prazo`: os dias de `limites.prazoDosDados`, de 1 a 15 (o teto da LGPD, art. 19, II), contados do pedido e guardados nele (também na base) |
| `DELETE /pedidos/:id` | Retira |

A cópia não leva código da loja, nome de outra pessoa nem recado da missão. O Responsável leva a empresa; os outros gestores, o próprio cadastro, as unidades que cuidam e, com acesso ao dinheiro, a cobrança. Os anexos do suporte entram com nome, tamanho e endereço para baixar; excluir a conta do autônomo apaga os anexos, e os da empresa saem quando ela encerra.

## Excluir (`POST /api/v1/conta/excluir`)

```json
{ "senha": "...", "confirmacao": "EXCLUIR" }
```

`GET /conta/excluir` diz antes, sem mudar nada: `{ pendencias, inativada: { ate } | null }`.

Recusa com `conta-com-pendencia` (422) e `pendencias: [{ id, texto }]` enquanto houver:

- **Autônomo:** `missao`, `horas`, `receber`, `contestacao`.
- **Empresa:** `unico-responsavel` e, junto, `missao`, `horas`, `fatura`, `saldo`.

Tudo em uma transação; os arquivos saem do disco depois. E-mail e CPF ficam livres. A linha de `contas` continua, vazia, porque missões, ganhos e Pix apontam para ela.

Ficam com a empresa: logo, contrato, procuração e as conversas com o suporte.

Erros: `senha-incorreta` · `ja-aprovado`, `sem-arquivo`, `ja-decidido`, `nao-responsavel` (422) · `em-analise` (409).
