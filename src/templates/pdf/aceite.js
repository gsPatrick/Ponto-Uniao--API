/** Comprovante de aceite de um texto legal, com o texto inteiro como estava no dia. */
import { assinado, data } from "./_escrever.js";

/** [[assim]] marca o que falta preencher no texto. No papel, sai sem os colchetes. */
const limpo = (t) => (Array.isArray(t) ? t.map(limpo) : t.replace(/\[\[|\]\]/g, ""));
export default function aceite({ conta, texto, versao, em, quem, exato, papel }) {
  return {
    ...assinado(papel), selo: { texto: `Aceito em ${data(em)}`, tom: "certo" },
    campos: [["Texto", texto.title], ["Versão", versao], ["Conta", conta], ["Aceito em", data(em)], ["Aceito por", quem]],
    blocos: [
      ...(exato ? [] : [{ paragrafos: ["O texto exato desta versão é de antes do nosso histórico. Abaixo está o texto mais antigo que guardamos."] }]),
      { titulo: "Em resumo", paragrafos: [limpo(texto.summary)] },
      ...texto.sections.map((s, i) => ({ titulo: `${i + 1}. ${s.title}`, paragrafos: s.body.map(limpo) })),
    ],
  };
}
