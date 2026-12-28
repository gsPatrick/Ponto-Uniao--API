# Distância até a missão

A posição vem do **CEP da rua**, dos dois lados, pela AwesomeAPI (`src/providers/posicao-cep`). Só o CEP sai daqui. Cada CEP é perguntado uma vez e fica em `posicoes_cep`, com a cidade, que a equipe vê na ficha. Os de antes da migração 141 são perguntados de novo, para completar a cidade.

- É em **linha reta**, e o ponto é o da rua, não o do número. Em cidade com um CEP só, é o centro dela.
- `km` vem `null` quando falta o CEP de um dos lados. Distância errada é pior que nenhuma.
- `PATCH /v1/autonomo/perfil` aceita `cep`. Endereço novo sem CEP fica sem distância.
- CEP novo vai para a fila: salvar não espera o serviço de fora, e a tela busca de novo quando a posição chega. Serviço fora do ar não impede salvar. A tarefa `posicoes` completa pessoas, unidades e missões por começar.
