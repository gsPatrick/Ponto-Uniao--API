/** O que o cadastro pede, pela lista do dia em que a pessoa começou. A lista muda no painel, e quem está no meio não é pego de surpresa. */
import { documentoDe, papeisDoDocumento } from "../../config/conteudo/documentos.js";
import { Documento } from "../../models/index.js";
import { conteudoDe } from "../conteudo/conteudos-ler.service.js";

/** [{ id, nome, ajuda, exigido, papeis }], sem os desligados. A procuração só entra quando quem abre a conta não é sócio. */
export async function documentosDoCadastro(c, transaction) {
  const lista = (await conteudoDe("documentos", c.conteudoVersao, transaction))[c.tipo];
  return lista.filter((d) => d.uso !== "desligado" && (d.id !== "procuracao" || c.dados.vinculo === "procurador")).map((d) => ({ id: d.id, nome: d.nome, ajuda: d.ajuda, texto: d.texto, soFoto: d.soFoto, exigido: d.uso === "exigido", papeis: papeisDoDocumento(d.id) }));
}
/** Para a tela e para a equipe: o que foi pedido e o que chegou. */
export const comEnvio = (docs, prontos) => docs.map((d) => ({ ...d, enviado: d.papeis.every((p) => prontos[p]) }));
/** Os que têm arquivo próprio no cadastro (`doc:...`) viram documentos aprovados da conta. Os outros já valem pelo arquivo do cadastro. */
export async function guardarDoCadastro(c, prontos, transaction) {
  for (const d of await documentosDoCadastro(c, transaction)) {
    const arquivo = !documentoDe(c.tipo, d.id).do.length && prontos[d.papeis[0]];
    if (arquivo) await Documento.create({ contaId: c.contaId, tipo: d.id, arquivoId: arquivo.id, situacao: "ok", pedido: false, motivo: "", enviadoEm: c.enviadoEm, aprovadoEm: c.decididoEm, decididoPor: c.decididoPor, conteudoVersao: c.conteudoVersao }, { transaction });
  }
}
