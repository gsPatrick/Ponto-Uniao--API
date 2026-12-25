# Travas do banco

Duas ações que travam as mesmas linhas em ordem trocada esperam uma pela outra. O banco derruba uma delas (`deadlock detected`), e quem pediu recebe erro interno. Por isso a ordem é uma só:

**empresa → unidade → o resto** (cobrança, fatura, contestação, movimento).

Quem muda uma missão trava a missão, depois a unidade, e não trava a empresa.

| Quem | Empresa | Depois |
|---|---|---|
| Publicar missão | `LOCK.SHARE` | Unidade com `lock: true` |
| Bloquear, desativar, reativar, encerrar, dívida, dados, gestores | `LOCK.NO_KEY_UPDATE` | Unidades, por id, quando precisar |
| Suspeita em documento da empresa | `LOCK.NO_KEY_UPDATE` | Todas as unidades, por id |
| Recusar, pedir outra ou trocar a procuração ou o contrato social; mudar o vínculo; o sócio que sai | `LOCK.NO_KEY_UPDATE` | Todas as unidades, por id |
| Saldo, recarga, cobrança, fatura, contestação | `LOCK.NO_KEY_UPDATE` | Unidade, cobrança ou fatura |
| Mudar uma missão: lugares, presença, cancelar | não trava | Missão, depois unidade |

## Dinheiro de uma pessoa

**autônomo (a fila dela) → Pix → ganhos.** `travarCarteira()` vem sempre primeiro, com `lock: true` na linha de `autonomos`. Trocar a chave, antecipar, fechar a semana, reenviar, marcar feito ou devolvido e desativar a conta entram nessa fila. Por isso, quem marca como feito enxerga a troca de chave que acabou de acontecer. Prova: `test/concorrencia/chave-e-pix-feito.test.js`.

## Por quê

- **Nunca `lock: true` na empresa.** Ele também segura quem só grava uma linha ligada a ela, como missão ou aviso, por causa da chave estrangeira. `NO_KEY_UPDATE` faz a mesma fila entre quem muda a empresa e deixa essas gravações passarem.
- **Publicar usa `SHARE`.** Espera quem está parando a empresa, e quem para espera por ela. Duas lojas da mesma empresa publicam juntas.
- **A situação é lida com a empresa travada.** O que o middleware leu antes pode ter mudado na espera.
- Serviço novo que muda a situação da empresa só precisa travar com `NO_KEY_UPDATE`.

Provas: `test/concorrencia/travas-da-empresa.test.js`, `publicar-e-parar.test.js`, `alerta-de-empresa.test.js` e `procuracao.test.js`.
