/** O motivo com que a equipe recusa um arquivo, como está na lista agora. */
import { prontaDe } from "../../config/conteudo/recusas.js";
import { conteudoAgora } from "../conteudo/conteudos-ler.service.js";
import { escolher } from "../conteudo/listas.service.js";

/** { id, grupo, nome, texto, devolve, versao }, ou nada quando a equipe não escolheu um da lista. */
export async function recusaDeAgora(id, transaction) {
  if (!id) return undefined;
  const item = await escolher("recusas", "itens", id, { campo: "recusa", erro: "Escolha o motivo da recusa." }, transaction);
  return { ...prontaDe(item), versao: (await conteudoAgora("recusas", transaction)).versao };
}
