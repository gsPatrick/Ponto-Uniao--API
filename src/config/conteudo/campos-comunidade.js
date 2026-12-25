/** Os campos da chave `comunidade` no painel. */
import { FAIXAS, LISTAS_DA_COMUNIDADE, PODE } from "./comunidade.js";

const onde = ["autonomo.comunidade-aberta"], simNao = (campo, nome, ajuda) => ({ campo, nome, tipo: "simNao", max: null, ajuda, onde });
const situacao = (campo, nome) => ({ campo, nome, tipo: "escolha", max: 10, opcoes: PODE, obrigatorio: true, ajuda: "publicar, ler ou nada.", onde });
export const CAMPOS_COMUNIDADE = [
  simNao("publicacaoPassaAntes", "A equipe aprova a publicação antes", "Desligado, aparece na hora, e a equipe tira depois se precisar."), simNao("comentarioPassaAntes", "A equipe aprova o comentário antes", "Desligado, aparece na hora."),
  simNao("comFoto", "Aceita foto na publicação", "Desligado, as fotos já publicadas continuam."),
  { campo: "missoesParaPublicar", nome: "Missões feitas para poder publicar", tipo: "numero", min: 0, max: 1000, obrigatorio: true, ajuda: "0 é qualquer pessoa.", onde },
  situacao("suspensa", "Reservas suspensas: pode"), situacao("verificacao", "Conta em verificação: pode"), situacao("desativada", "Conta desativada: pode"),
  ...Object.entries(FAIXAS).map(([id, [nome, min, max]]) => ({ campo: `limites.${id}`, nome, tipo: "numero", min, max, obrigatorio: true, ajuda: `De ${min} a ${max}.`, onde })),
  ...Object.entries(LISTAS_DA_COMUNIDADE).flatMap(([id, nome]) => [{ campo: `${id}.*.nome`, nome: `${nome}: nome`, tipo: "linha", max: 40, obrigatorio: true, neutro: true, onde }, simNao(`${id}.*.ligado`, `${nome}: ligado`, "Desligado, some da escolha. O que já foi publicado continua.")]),
  { campo: "aviso", nome: "Aviso de quem entra", tipo: "texto", max: 400, obrigatorio: true, ajuda: "Diz o que aparece para os outros. Confira com o advogado antes de mudar.", onde },
  { campo: "combinado.*", nome: "Combinado", tipo: "linha", max: 160, obrigatorio: true, onde },
];
