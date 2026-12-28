# PDFs

- **Modelos:** `src/templates/pdf/<nome>.js`, um por documento. Cada um só diz o que vai no papel; o desenho é um só, em `_base.js` (faixa azul com a logo, valor grande, campos, linhas, total, rodapé).
- **Letras:** as da marca, em `src/templates/pdf/fontes/`. As mesmas dos e-mails.
- **Ver todos:** `npm run pdfs` e abra `previa-pdfs/index.html`. Os dados são inventados, em `scripts/pdfs-de-exemplo.js`: sem dados, normal e extremo.
- **Montar:** `montarPdf(modelo, dados)`, em `utils/papel-pdf.js`. Entregar: `enviarPdf(res, nome, conteudo)`, sempre sem cache.
- **Do painel:** título, observação, rodapé, contato, razão social, CNPJ e endereço. Fatura, comprovante, Pix e aceite saem com os textos do dia em que nasceram.

| Rota | Modelo | Quem baixa |
|---|---|---|
| `GET /empresa/faturas/:id.pdf` | `fatura` | Quem cuida do dinheiro, no seu alcance |
| `GET /empresa/faturas/:id/recibo.pdf` | `comprovante` | O mesmo. Antes de paga: 422 `nao-paga` |
| `GET /empresa/gastos.pdf?mes=&unidade=` | `gastos` | O mesmo. Sem mês, o atual |
| `GET /autonomo/ganhos/extrato.pdf` | `extrato` | A própria pessoa. Aceita os filtros da tela |
| `GET /autonomo/ganhos/informe.pdf?ano=` | `informe` | A própria pessoa |
| `GET /autonomo/ganhos/pix/:id.pdf` | `pix` | A própria pessoa. Antes de cair: 422 `nao-pago` |
| `GET /termos/aceites/:id.pdf?texto=` | `aceite` | Quem aceitou. `termos`, `privacidade` ou `conta-propria` |
| `GET /{autonomo,empresa,equipe}/relatorios/:id.pdf` | `relatorio` | Cada área, só o que é dela. Detalhes em `Relatorios.md` |

## Regras

- Os papéis de quem trabalha (`pix`, `extrato`, `informe`) nunca citam a taxa da empresa. `test/integracao/dinheiro/pdfs.test.js` confere.
- No extrato, o Pix que ainda não saiu vem à parte, em "A caminho", e fica fora do total.
- Emoji e símbolos que a letra não tem são retirados.
- O front desenha a prévia em `lib/papers.js`, com a mesma cara. Mudou um, mude o outro.

## Criar um documento

1. Crie o arquivo em `src/templates/pdf/` e ponha em `index.js`.
2. Ponha o exemplo normal, sem dados e extremo em `scripts/pdfs-de-exemplo.js`.
3. Crie a rota e o teste de quem pode baixar.
