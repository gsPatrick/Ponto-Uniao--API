/** O comprovante de aceite, com o texto inteiro como estava no dia. Um PDF por texto. */
import { Aceite } from "../../models/index.js";
import { naoExiste } from "../../utils/app-error.js";
import { montarPdf } from "../../utils/papel-pdf.js";
import { assinatura } from "../conteudo/emissor.service.js";
import { textoAceito } from "./termos.service.js";

export async function aceitePdf(q, id, qual) {
  const { textos, versao, em, quem, exato } = await textoAceito(q, id), texto = textos.find((t) => t.id === qual);
  if (!texto) throw naoExiste("Não encontramos este texto.");
  const { conteudoVersao } = await Aceite.findByPk(id, { attributes: ["conteudoVersao"] });
  const conta = q.empresa ? q.empresa.razao || q.empresa.nome : q.autonomo.nome;
  return { nome: `aceite-${qual}-${versao}.pdf`, conteudo: await montarPdf("aceite", { conta, texto: { ...texto, title: texto.name }, versao, em, quem, exato, papel: await assinatura("aceite", conteudoVersao) }) };
}
