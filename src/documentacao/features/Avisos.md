# Avisos e mudança ao vivo

## Como um aviso anda

1. Quem faz a ação chama `avisar(...)` dentro da mesma transação. Se ela for desfeita, o aviso some junto.
2. `avisos-distribuir` vê quem recebe e por onde, e grava uma linha em `entregas` por pessoa e canal.
3. `avisos-entregar` manda as notificações, e `avisos-email`, os e-mails, cada um na sua fila, em lotes de dez contas e com uma conexão só: a rede responde para todos ao mesmo tempo, e o banco, um por vez. Para depois de 20 segundos e continua na volta seguinte. Falhou, tenta de novo depois de 1, 5, 30 e 120 minutos [EX], e só no aparelho em que faltou.

Várias cópias da API podem entregar juntas. Se uma cair entre mandar e anotar, outra manda de novo depois de 3 minutos: nesse caso raro o aviso pode chegar duas vezes.

`entregas.situacao`: `esperando`, `enviada`, `falhou`, `dispensada` (o motivo fica em `erro`). WhatsApp fica `dispensada` até haver fornecedor.

## Avisos (`/api/v1/avisos`, autônomo ou gestor)

| Rota | Para quê |
|---|---|
| `GET /?limite=&cursor=` | O sino: pendências e avisos, com `lido`. Junto vem `novos` |
| `GET /novos` | Só a conta |
| `POST /lidos` | `{ ids }` → `{ novos }` |
| `GET /chave` | Chave pública para o aparelho, sem sessão |
| `POST /aparelhos` | A inscrição do navegador: `{ endpoint, keys }` |
| `DELETE /aparelhos` | `{ endpoint }`; sem ele, os aparelhos da sessão |
| `POST /teste` | `{ kind, endpoint? }`: manda um exemplo |

```json
{ "id": "e1766577600000-…", "kind": "evento", "to": "voce", "title": "…", "text": "…", "at": "2026-12-24T09:00", "mission": "…", "lido": false }
```

Pendência tem id próprio (`presenca-…`, `horas-…`) e some quando a situação se resolve.

## Textos e canais editáveis

Cada aviso é um modelo de `config/conteudo/avisos.js`: título, texto e botão, com os `{dados}` que cabem. A equipe troca pela chave `avisos` de `/v1/equipe/conteudos`, com versão, motivo e histórico ([Conteúdo](Conteudo.md)). Os textos aprovados são os iniciais.

```js
await avisar({ conta, modelo: "perdeu-lugar", dados: { missao: missaoEscrita(m), prazo: "2 horas" }, missao: m.id, chave }, transaction);
```

- **O aviso guarda o texto de quando nasceu.** `eventos` tem `modelo` e `conteudo_versao`. O botão e os canais também são os dessa versão.
- **Canais:** `sino`, `celular` e `email` ligam e desligam por aviso. Ligado, ainda vale a escolha de cada pessoa. Desligado em todos, o aviso só fica guardado, para a tarefa não tentar de novo.
- **Obrigatórios:** os de dinheiro, segurança e dados pessoais (`fixo`). O texto muda, e desligar é recusado (400), ou ignorado, se alguém gravar direto no banco.
- **O que muda o dia da pessoa** (missão cancelada, reserva cancelada, suspensão, lugar perdido, turma mudou): cada canal desliga, e pelo menos um fica. Gravado tudo desligado, sobra o sino. A lista é `MUDAM_O_DIA`.
- **A API recusa** acusação ("fraude", "golpe", "adulterado", "falsificado") e a taxa da empresa, no texto e no motivo que a equipe digita na decisão. Também recusa valor, documento e código em texto que vai ao celular.
- **A loja** só recebe o que está em `chaves` do modelo: nunca o motivo de uma verificação nem outra missão. `lugar-livre` não aceita nem o nome.
- **Linhas do sino calculadas na hora** usam o título do mesmo modelo, com o texto de agora. As que só existem no sino começam com `sino-`.
- **Fatura e bloqueio da empresa** também são modelos: `fatura-fechou`, `fatura-perto`, `fatura-hoje`, `fatura-venceu`, `bloqueio-divida`, `fatura-paga`, `bloqueio-equipe` e `conta-liberada`. São de dinheiro: o texto muda, e não desligam. Nos dois últimos, `{explicacao}` vem pronta da API (`textoBloqueio` e `textoLiberada`), e frase que acusa é cortada.
- Nenhuma feature manda mais texto pronto. `avisar` ainda aceita `tipo`, `titulo` e `texto`, só para os testes da entrega.

Aviso novo: uma linha em `config/conteudo/avisos.js`. O valor inicial entra sozinho em quem já tem versão gravada.

## Textos prontos (`avisos-prontos.service.js`)

Quem faz a ação chama na mesma transação. A chave impede repetir.

| Função | Diz |
|---|---|
| `avisarPixFeito(repasse, t)` | Pix enviado; no antecipado, "Sua antecipação foi paga" |
| `avisarPixDevolvido(repasse, vez, t)` | O Pix voltou, confira a chave |
| `avisarRecargaConfirmada(cobranca, t)` / `avisarRecargaRecusada(cobranca, motivo, t)` | O resultado da recarga, só para quem cuida do dinheiro |
| `avisarSuspensao({ conta, por, ate, missao, chave }, t)` | `por`: `falta` ou `sem-confirmar`. Sempre com o dia e a hora em que acaba |

O autônomo nunca lê sobre a taxa da empresa. Aviso de fatura só existe se existir fatura: com a regra em saldo, nenhuma nova é fechada, e a dívida antiga continua avisando.

## Regra trocada no painel

O pedido de presença (tarefa e sino) usa a janela da versão gravada na reserva, e a tarefa junta com `regras_versoes` na mesma consulta. O próximo Pix usa a data gravada no ganho. Só o saldo baixo segue a regra de agora: fala do saldo de agora.

## Quem recebe

- **Empresa:** pelo papel e pela unidade. Gestor de uma unidade só vê os da dela.
- **Obrigatórios:** os de segurança, dinheiro e dados pessoais (`fixo`) ficam no sino mesmo com o sino ou a escolha desligados. No celular e no e-mail, vale a escolha da pessoa. Nos `events` da base, vêm com `must: true`.
- **O que a tela oferece:** `avisos` em `GET /v1/config` traz, por área, `canais` e `escolhas: { perto: { canais, obrigatorio } }`, sem textos. Escolha sem canal: a equipe desligou todos os avisos dela. O WhatsApp só entra quando houver por onde enviar.
- **Escolhas:** `lembrete`, `perto`, `pagamentos`, `vagas`, `chegadas`, `horas`, `faturas` e os canais. Quem nunca mexeu usa os mesmos padrões do front: sino e e-mail ligados, celular e WhatsApp desligados.
- **Não perturbe:** o aviso espera a faixa acabar. O que é da missão do dia passa.
- **Aviso atrasado** não sai: vale a regra `AVISO_VALE_H`, do painel (24 h). O que só serve na hora tem prazo próprio, em `TIPOS`.
- **Na hora de mandar** tudo é conferido de novo: escolha, papel, sessão e se já foi lido.
- **Mais de três juntos** viram um só.
- **Tela bloqueada:** valor, documento e código são cortados do texto.

O aparelho só é aceito com endereço `https` dos serviços do Google, Mozilla, Apple e Microsoft. Resposta 404 ou 410 apaga a inscrição.

## Ao vivo (`GET /api/v1/eventos`)

Server-Sent Events. Abra **antes** de buscar os dados da tela, ou busque de novo ao receber `ligado`.

| Evento | O que fazer |
|---|---|
| `ligado` | Conexão pronta |
| `mudou` | `{ missao?, aviso }`: buscar de novo o que mudou |
| `tudo` | Pode ter perdido algo: buscar tudo |
| `sair` | A sessão acabou |

Só diz que mudou, nunca o conteúdo. `?area=` escolhe a área, porque o navegador não manda cabeçalho aqui. Até 6 conexões por conta [EX].

Erros: `desligado` (503, sem chaves) · `sumiu` (410, inscrever de novo) · `muitos` (429, com `Retry-After`).
