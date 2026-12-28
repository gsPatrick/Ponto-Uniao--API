# Relatórios

Um motor só (`src/features/relatorios/relatorios.service.js`) para as três áreas. A tela, o PDF e a planilha usam a mesma consulta: os números são sempre iguais.

| Rota | Quem |
|---|---|
| `GET /autonomo/relatorios/:id` | A própria pessoa, também com a conta desativada |
| `GET /empresa/relatorios/:id` | O gestor, no alcance dele. Os de dinheiro, só para quem cuida do dinheiro |
| `GET /equipe/relatorios/:id` | A equipe |

Cada uma também responde em `.pdf` e `.csv`.

## Relatórios

- **Autônomo** (`do-autonomo.js`): `ganhos`, `recebimentos`, `meses`, `presenca`, `gastos`, `avaliacoes`
- **Empresa** (`da-empresa.js`): `gastos`, `unidades`, `saldo`, `estornos`, `faturas`, `missoes`, `presenca`, `pessoas`
- **Equipe** (`da-equipe.js`): `ganho`, `pix`, `recargas`, `saldos`, `faturas`, `missoes`, `funcoes`, `presenca`, `autonomos`, `empresas`, `avaliacoes`, `suporte`

## Filtros

`periodo` (`semana`, `mes`, `passado`, `tres`, `ano`, `tudo` ou `datas`, com `de` e `ate`), `unidade`, `funcao`, `situacao`, `busca`, `limite` e `cursor`. Sem `periodo`, vale o mês inteiro. Filtro que o relatório não tem: 400.

## Resposta

`{ id, nome, periodo: { de, ate }, somas: [{ nome, valor }], situacoes: [{ id, nome }], itens: [{ id, data, texto, apoio, valor, selo }], total, proximo }`. Os valores já vêm escritos.

## Regras

- Quem trabalha nunca vê a taxa da empresa. A loja nunca vê quem desistiu.
- Quem cuida de uma unidade só vê a dela, em todo formato.
- O arquivo leva até 5.000 linhas e avisa quando corta. As somas são sempre de tudo.
- O que a equipe baixa fica no Registro (`relatorio.baixar`), com os filtros.
- Relatório novo: um item no arquivo da área, o mesmo em `lib/reports.js` do front e uma linha aqui.
