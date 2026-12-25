# Avisos e mudança ao vivo

## Como um aviso anda

1. Quem faz a ação chama `avisar(...)` dentro da mesma transação. Se ela for desfeita, o aviso some junto.
2. `avisos-distribuir` vê quem recebe e por onde, e grava uma linha em `entregas` por pessoa e canal.
3. `avisos-entregar` manda. Falhou, tenta de novo depois de 1, 5, 30 e 120 minutos [EX], e só no aparelho em que faltou.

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
- **Escolhas:** `lembrete`, `perto`, `pagamentos`, `vagas`, `chegadas`, `horas`, `faturas` e os canais. Quem nunca mexeu usa os mesmos padrões do front: sino e e-mail ligados, celular e WhatsApp desligados.
- **Não perturbe:** o aviso espera a faixa acabar. O que é da missão do dia passa.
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
