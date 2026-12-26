# Conteúdo, comunidade e vida

## Conteúdo (`GET /api/v1/config`, sem sessão)

Funções, regras, cursos, dicas, frases, versículos, conquistas, motivos, dúvidas, textos legais, feriados, emergência, contatos, empresa, seguro e camiseta. Vem com `versao` e `ETag`: mande `If-None-Match` e receba `304` se nada mudou.

O que vale fica em `conteudos_versoes`, que só cresce: cada troca é uma linha, com antes, depois, quem, quando e motivo. O número é um só para todas as chaves. `src/config/conteudo/` tem os valores iniciais, e mudar lá **não muda o que está valendo**: grave com `gravarInicial` (`utils/conteudo-inicial.js`) em uma migração nova. Um teste acusa quem esquecer. `aplicativo.minima` só muda no código.

`remetente`, `emails`, `avisos` e `recusas` não saem nesta rota, que é pública. O cabeçalho manda perguntar sempre (`no-cache`), e o 304 é barato. A base das duas áreas traz `configVersao`: mudou, a tela lê de novo. Traz também `regrasVersao`, a versão das regras que valem: há regra que não sai aqui, como a taxa da empresa, e só por ela a tela sabe que mudou. E `conta`, o número da conta que entrou, para o aparelho nunca juntar dados de duas pessoas. `regras.BILLING` diz se a fatura mensal está ligada: o site público fala dela.

## No código

| Para | Use |
|---|---|
| Mostrar agora | `(await conteudoAtual()).contatos`: já está na memória |
| Gravar algo novo | `const { versao, valor } = await conteudoAgora("contatos", transaction)` |
| Registro que já existe | `await conteudoDe("empresa", fatura.conteudoVersao)` |

`conteudo_versao` existe em aceites, faturas, repasses, cobranças, missões, documentos, e-mails, pedidos, alertas e carteiras, com a versão de agora como padrão do banco. Nos e-mails, é a de quando entrou na fila, e é com ela que ele sai. `entregas` (aviso por e-mail) também tem, e `eventos`, a do texto do aviso.

### Chave nova
1. Valor inicial em `EDITAVEL`, em `config/conteudo/index.js`, e na resposta de `montar`, se for pública.
2. Formato em `POR_CHAVE` (`equipe-apoio.constants.js`).
3. Cada campo em `CAMPOS` e o nome em `NOMES_CONTEUDO` (`config/conteudo/campos.js`), com `onde` ele aparece. Lugar com fonte nova entra em `LUGARES` e em `FONTES`, no teste `integracao/conteudo/campos.test.js`. Esse teste troca cada campo e procura o texto novo em cada lugar.
4. Uma migração com `gravarInicial(sql, "chave", valor)`, com o valor escrito nela.

Título, botão e mensagem de erro de página ficam no código: decisão do dono em 25/12/2026.

## Trocar (`/api/v1/equipe`, só a equipe)

Rotas em [Painel-Rotas](Painel-Rotas.md). Chaves: `contatos`, `empresa`, `privacidade`, `remetente`, `legal`, `cursos`, `dicas`, `frases`, `versiculos`, `assuntos`, `novidades`, `duvidas`, `emergencia`, `seguro`, `camiseta`, `emails` (veja [E-mails](Emails.md)), `avisos` (veja [Avisos](Avisos.md)), `motivos`, `opcoes`, `documentos`, `recusas`, `motivosDaEquipe`, `lgpd`, `limites` (veja Listas, abaixo), e ainda `funcoes` e `regras`, que publicam uma versão das regras. `contatos`, `empresa`, `privacidade` e `remetente` pedem a senha.

Vale para todo texto: sem HTML nem código, sem letra invisível, só as `{chaves}` do campo, com as que ele `pede`, e **sem a taxa da empresa escrita à mão** (10% ou a de agora, em número ou por extenso). Adicional e antecipação têm porcentagem própria e passam.

Texto de página do site, com o título e a descrição na busca, não é editável, por decisão do dono em 25/12/2026: fica em `FRONT/lib/siteTexts.js`, e o que cita regra em `FRONT/lib/siteRules.js`. As chaves `site` (106) e `sitemeta` (101) continuam no banco, e ninguém as lê.

Vazio não vira exemplo: sem WhatsApp, o botão some. O WhatsApp é guardado com 55, como o link pede. O crédito de quem desenvolveu o site não é campo, por decisão do dono.

### Listas

| Chave | Listas | Não desliga |
|---|---|---|
| `motivos` | `acertoDeHoras`, `entradaNegada`, `ganho`, `fatura`, `falta`, `nota`, `notaDaLoja`, `cancelamento` | "Outro", menos nas notas |
| `opcoes` | `gastos`, `oferece`, `segmentos`, `transporte`, `experiencias` | "Outro" em `gastos` e `segmentos` |
| `motivosDaEquipe` | `cadastro`, `desativarAutonomo`, `desativarEmpresa`, `bloquearEmpresa`. Só a equipe recebe, em `GET /equipe/motivos` | |
| `documentos` | `autonomo`, `empresa`, com `ajuda`, `texto`, `tipo`, `soFoto` e `uso` | `identidade`, `selfie` e `responsavel` são sempre exigidos |
| `recusas` | `itens`, com `grupo` e `texto` | um de cada grupo precisa ficar |
| `lgpd` | `pedidos`, com `texto` | os seis da lei |
| `situacoes` | os nomes de `enviado`, `atendimento`, `respondido` e `encerrado` | só o nome muda |
| `bloqueio` | o que a empresa bloqueada lê: `divida`, `equipe`, `motivo` e `vencida` | vale o texto do dia do bloqueio |
| `limites` | tamanho de cada texto, com mínimo e máximo em `campos`: justificativa, notas, dados, apresentação, horários informados, entrada negada, valores, cobrança e suporte | |

Fora destas chaves: `camiseta.tamanhos`, `[{ id, nome, ligado }]`, que vira só os nomes ligados em `/config`; `assuntos.desligados` e `duvidas.desligadas`, opcionais, com o mesmo formato da parte ligada: o que está desligado fica guardado para a equipe e não sai em `/config`.

Item: `{ id, nome, ligado }`. Mande todos: tirar um dá 422 `em-uso`, com o caminho em `campo`. Desligado, some da escolha, e quem já tinha continua com ele. O `grupo` de uma recusa não muda. Voltar a uma versão antiga deixa desligado o que nasceu depois.

No código: `escolher(chave, lista, pedido, { campo, erro, atual }, transaction)` e `conferirLimite`, em `conteudo/listas.service.js`. O pedido vale pelo id, pelo nome de agora ou pelo inicial. O registro guarda o nome, ou o id com `conteudo_versao`, lido por `nomeNaEpoca`. Nas listas que mandam o nome (`ganho`, `fatura`, `nota`, `notaDaLoja`, `cancelamento` e `gastos`), cada item é `[nome, nome, id]`: os dois primeiros são os de sempre, e o `id` não muda quando a equipe troca o nome. Para saber qual é "Outro", compare o `id` com `outro`, nunca o nome. As demais são `[id, nome]`. Em `GET /v1/config`, `motivos`, `opcoes`, `documentos` e `lgpd` saem como antes, só com os ligados; `desligados` traz os nomes de quem já escolheu, e `limites`, os tamanhos.

Em `documentos`, `uso` toma o lugar de `ligado`: `exigido`, `opcional` ou `desligado`. Veja [Documentos](Documentos-e-LGPD.md). O que a loja oferece aparece na missão com o nome do dia em que ela foi publicada, em `perkNames`.

Ação feita sem internet (`X-Feito-Em`): na justificativa, no acerto de horas e na entrada negada, vale o motivo que existia naquela hora, com o nome de lá, mesmo que tenha sido desligado depois. O tamanho do texto da justificativa segue a mesma ideia. No código, `escolher(..., { feito })`.

### Funções, regras e termos

Valem em até 5 segundos em todas as cópias da API, sem reiniciar.

| Chave | Cuidados |
|---|---|
| `funcoes` | `[{ id, nome, centavos, curso?, conquista?, ativa? }]`, a lista inteira. O valor novo só entra em missão nova. Função que existe não sai: use `ativa: false`. Com `curso: true`, o curso de mesmo id precisa existir antes. Não tem `DELETE`. Salvar aqui publica uma versão das regras |
| `regras` | Continua aceito, e publica uma versão. O jeito novo é [Regras](Regras.md), com motivo, histórico e aviso quando outra pessoa salvou antes. A resposta traz `textosACorrigir`, só com o que a equipe reescreveu com o número à mão |
| `legal` | `{ versao, data, minuta, mudancas, textos }`. A versão precisa ser maior que a atual. `minuta` só desliga sem partes entre `[[ ]]` e com razão social, CNPJ, endereço e encarregado preenchidos. Todos precisam aceitar de novo. Não tem `DELETE`: publique outra versão |

Mudou uma regra citada nos termos? A versão dos termos sobe sozinha e pede novo aceite, dizendo o que era e o que é.

Dúvidas e termos usam `{chaves}` no lugar dos números: `{confirmar_entre}`, `{sem_confirmar}`, `{cancelar_ate}`, `{faltas}`, `{seguidas}`, `{repasse}`, `{antecipar}`, `{pagar}` e outras, em `config/regras-texto/frases.js`. O painel mostra e aceita as chaves; `GET /config` entrega o texto pronto. `{taxa}` só funciona nas dúvidas e mudanças da empresa e nunca traz o número: vira "Você vê a taxa antes de publicar." Esta rota responde sem login, e o autônomo não pode ver quanto a empresa paga. Frase que não se aplica some, como a das missões seguidas com o limite desligado.

A pasta `config/regras-texto` é igual a `FRONT/lib/regras-texto`: mude nos dois lados. Um teste acusa a diferença. Texto legal mudou? Suba `VERSAO` em `textos/meta.js`.

Razão social e CNPJ trocados também sobem a versão (`0.2-31`) e pedem novo aceite. Contato não: entra por `{contato}` e muda na hora, até no termo já aceito.

No código, ação nova lê `regrasAgora(transaction)` e registro que já existe lê `regrasDe(versao)`. Veja [Regras](Regras.md).

**Seguro ainda é exemplo:** `seguro.valendo` é `false`.

## Comunidade (`/api/v1/comunidade`, autônomo)

| Rota | Para quê |
|---|---|
| `GET /dicas?assunto=&limite=&cursor=` | Dicas com a soma das reações e a sua |
| `PUT /dicas/:id/reacao` | `{ reacao: "ajudou" \| "usar" \| "faco" \| null }`. Uma por pessoa |
| `POST /dicas` | `{ texto }`. Entra em análise |
| `DELETE /dicas/:id` | Retira a sua |
| `GET /mural` | Suas reações e sugestões |

A equipe decide em `GET /equipe/dicas` e `POST /equipe/dicas/:id/decisao`: `publicar` com `assunto`, ou `recusar`, com `motivo` se quiser (a pessoa lê). O nome de quem sugeriu nunca aparece.

### Pessoas da Comunidade (mesma base, só autônomo)

| Rota | Para quê |
|---|---|
| `GET /eu` | O que posso (`pode`: `publicar`, `ler` ou `nada`, com `porque`), meu perfil, o que espera a equipe e quem bloqueei |
| `PUT /eu` | Entrar, voltar ou mudar: `{ nome, lugar, apresentacao, mostra: { foto, lugar, funcoes, conquistas, pontos } }` |
| `DELETE /eu` | Sair. Esconde perfil, publicações e comentários; voltar mostra de novo |
| `GET /publicacoes?assunto=&perfil=&limite=&cursor=` | As mais novas primeiro |
| `POST /fotos`, depois `PUT` em `enviarPara` | A foto da próxima publicação. Uma por pessoa: mandar outra troca |
| `POST /publicacoes` | `{ assunto, texto, foto? }` |
| `GET /publicacoes/:id`, `/foto`, `/comentarios` | Uma publicação |
| `POST /publicacoes/:id/comentarios` | `{ texto }` |
| `PUT` e `DELETE /itens/:id/ponto` | Dar e tirar o ponto, em publicação ou comentário. Um por pessoa, nunca no que é dela. Devolve `{ id, pontos, meuPonto }` |
| `GET /resumo` | O bloco do Início: `{ ligada, pode, dentro, pontos, pontosNovos, respostasNovas, recentes }` |
| `POST /visita` | A pessoa abriu a Comunidade: zera as novidades |
| `DELETE /itens/:id` | Apaga a sua publicação ou comentário |
| `GET /perfis/:id`, `/foto` | O perfil de alguém |
| `PUT` e `DELETE /perfis/:id/bloqueio` | Bloquear e desbloquear. Vale para os dois lados |
| `POST /denuncias` | `{ tipo: "item" \| "perfil", id, motivo, texto? }` |
| `POST /contestacoes` | `{ id?, texto }`. Sem `id`, contesta o perfil que ficou só para ler |

- O id do perfil é próprio: o da conta nunca sai. Só aparece o que está ligado em `mostra`.
- Telefone, e-mail, documento, endereço de site e código são recusados no texto.
- Quem publica, o que passa por aprovação, tamanhos, limites, assuntos, motivos e o que cada situação da conta pode ficam na chave `comunidade` de `conteudos_versoes`.
- `COMUNIDADE_LIGADA` começa **desligada**, e a equipe liga no painel depois que o advogado aprovar os termos. Na demonstração do front, ela aparece ligada. Desligada, não deixa entrar, publicar, comentar e dar ponto. Tirar o ponto, ler, apagar, sair, bloquear, denunciar e contestar continuam.
- `autor.pontos` é a soma do que as publicações e os comentários da pessoa receberam; `null` se ela esconde (`mostra.pontos`). Só conta o que está no ar: apagado, escondido, retirado ou de quem saiu não soma, e volta a somar se for liberado. **Não muda a Pontuação de 0 a 100 nem libera missão.**
- Em `GET /eu`, cada item de `minhas` traz `pai` (vazio na publicação), `assunto` e `foto`. O comentário também traz `pai`: é por ele que a tela pergunta "Apagar o comentário?" ou "Apagar a publicação?".
- O site mostra até as 200 publicações mais novas, e só busca os comentários de uma conversa quando a pessoa a abre.
- Ponto não manda e-mail nem push. No sino há uma linha com o total desde a última visita (`comunidade-pontos`), e a escolha `comunidade` desliga.
- Exclusão da conta apaga perfil, textos, fotos e pontos. "Baixar meus dados" traz tudo em `comunidade`.

Equipe: `GET /equipe/comunidade/fila?filtro=todos|analise|denuncias|contestacoes|retiradas|fora`, `POST /equipe/comunidade/itens/:id/decisao` (`publicar` ou `retirar`) e `POST /equipe/comunidade/perfis/:id/decisao` (`liberar` ou `parar`). Tirar e parar pedem `motivo`, que a pessoa lê. Tudo fica na auditoria, e quem denunciou nunca é mostrado à pessoa.

## Vida

Desligada pela regra `VIDA_LIGADA`, do painel: as rotas respondem 404, e o que a pessoa guardou continua. Ligada, funciona assim:

`GET /api/v1/vida/hoje` traz o texto do dia, que muda à meia-noite de Brasília. `PATCH /api/v1/autonomo/vida` com `{ tipo, salvas }`: `frase`, `versiculo` ou `nada`.
