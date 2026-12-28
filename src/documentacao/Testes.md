# Testes da API
O padrão do projeto está em `Maturacao/15-padrao-de-testes.md`. Aqui, só o uso.

## Rodar
| Comando | O que faz |
|---|---|
| `npm test` | Tudo, menos carga. Quatro partes, um banco para cada, esvaziado antes. Roda em uma cópia do código, então ninguém editando atrapalha |
| `npm run test:regressao` | Uma pasta: `unidade`, `integracao`, `contrato`, `regressao`, `seguranca`, `concorrencia` |
| `npm test -- test/unidade/taxa.test.js` | Um arquivo. `--partes=2` usa menos a máquina, `--do-zero` esvazia o banco, `--congelar` usa a cópia, só com o que o Git guardaria |
| `npm test -- --hora=23:57` | Finge outra hora, ou outro dia: `--hora=2027-01-31T23:57`. Acha teste que só passa de dia. O relógio do Postgres não muda |
| `npm test -- --sorte=7` | Embaralha a ordem dos arquivos. A mesma semente repete a mesma ordem |
| `npm run test:provas` | Tira cada correção, só na memória, e confere que a regressão falha |
| `npm run test:carga` | Carga leve: confere se os cenários funcionam. `-- --medir` mede, só com a máquina livre. `--ocupada` mede assim mesmo e anota a carga da máquina junto. `dia-comum --por-segundo=10,20,30 --segundos=60` procura o limite de uma cópia da API. `--fraco` imita um servidor pequeno, só no Mac. `aviso-para-todos` enche a fila com gente usando, `avalanche` manda muito mais do que cabe, e `telas-abertas` (com `--telas=2000`) liga um canal ao vivo por pessoa. A carga cheia usa menos de 300 MB de disco, medido em 28/12/2026 |
| `npm run test:migracoes` | Anota a soma das migrações novas |

Os bancos vêm de `DATABASE_URL` em `.env.test` e nascem sozinhos. Outro nome: `TESTE_BANCO="postgres://localhost:5432/meu_{n}_test"`. Banco que não termine em `_test`, ou de outro computador, é recusado.

Com menos de 4 GB livres no disco, nada roda. No fim, na falha ou no Ctrl+C, a rodada apaga só o que ela criou e diz o que os testes esqueceram para trás. Para investigar uma falha com os dados: `--manter`.

## Onde pôr
- `unidade/` conta pura. `integracao/<assunto>/` rota com banco. `contrato/` o que o site lê e o que a API responde.
- `regressao/` erro que já aconteceu. `seguranca/` quem pode ver e mexer. `concorrencia/` dois pedidos no mesmo instante.
- `carga/` cenários e metas. `apoio/` ajudantes, nunca teste.

## Escrever
- Os ajudantes `novaEmpresa`, `novoAutonomo`, `novaMissao`, `trocarRegras` criam os dados. Cada teste cria os seus.
- Hora: `adiantar` e `acertar`, de `utils/relogio.js`. Nunca espere um tempo fixo: espere a condição.
- Regressão conta o erro em um comentário, e ganha uma linha em `regressao/provas.js` com o trecho que a correção mudou.
- Rota nova entra sozinha em `seguranca/rotas.test.js`. Se ela é aberta para visitante, ponha lá o porquê.
- Desfazer uma migração no teste: `desfazerAte(sql, "029-nome.js")`, de `apoio/desfazer.js`. Ele acha sozinho as mais novas que precisam sair antes.
- Tempo de resposta se mede em `carga/`. Na bateria comum, conte consultas com `contarConsultas`, do apoio, um pedido por vez. Contar à mão é recusado: a API relê as regras a cada cinco segundos, e a releitura entrava na conta.
- Arquivo temporário: crie em `os.tmpdir()`, que é a pasta da rodada, e apague no fim do teste.
- Gateway de pagamento: use a Efí falsa (`apoio/efi-falsa.js`). Ela faz os certificados na hora com o `openssl`, versão 3 ou mais nova, que precisa estar instalado. Teste nunca chega à Efí de verdade: o provedor recusa.
- Teste pulado, arquivo sem teste e arquivo que não rodou contam como falha.

## Migração
Migração aplicada nunca muda: o ajuste é outra migração. A soma de cada uma fica em `test/apoio/migracoes.json`. `test:migracoes` só acrescenta as novas; se a soma de uma antiga mudou, desfaça a mudança.
