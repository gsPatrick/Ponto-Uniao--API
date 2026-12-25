/** Monta o e-mail com os textos que a equipe escreveu. Texto que der errado nunca segura o e-mail: ele sai com o inicial. */
import { contatoEscrito } from "../../config/regras-texto/escrever.js";
import { montarEmail } from "../../utils/email-html.js";
import { emFila } from "../../utils/em-fila.js";
import { log } from "../../utils/log.js";
import { conteudoAgora, conteudoDe } from "../conteudo/conteudos-ler.service.js";

export function montarCom(modelo, dados, textos, contatos) {
  const contato = contatoEscrito(contatos);
  try { return montarEmail(modelo, dados, { textos, contato }); } catch (e) {
    log.error({ modelo, motivo: e.message }, "texto do e-mail não serviu: saiu com o inicial");
    return montarEmail(modelo, dados, { contato });
  }
}
/** Os textos e quem assina são os da versão em que o e-mail nasceu. Os contatos são sempre os de agora: telefone velho não ajuda ninguém. */
export async function montarDaVersao(modelo, dados, versao) {
  const [textos, remetente, contatos] = await emFila([() => conteudoDe("emails", versao), () => conteudoDe("remetente", versao), () => conteudoAgora("contatos")]);
  return { ...montarCom(modelo, dados, textos, contatos.valor), remetente };
}
/** Para o aviso, que tem a fila dele e nasce na hora. */
export async function montarDeAgora(modelo, dados) {
  const [textos, remetente, contatos] = await Promise.all(["emails", "remetente", "contatos"].map((chave) => conteudoAgora(chave)));
  return { ...montarCom(modelo, dados, textos.valor, contatos.valor), remetente: remetente.valor };
}
