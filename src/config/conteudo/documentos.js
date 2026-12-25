/** Documentos de cada área. `photo`: só foto; sem ele, foto ou PDF. `do`: arquivos do cadastro que já valem por este documento. */
export const DOCUMENTOS = {
  autonomo: [
    { id: "identidade", name: "Documento com foto", hint: "RG ou CNH, com tudo legível.", text: "RG ou CNH, frente e verso, com tudo legível.", tipo: "Documento de identidade", icon: "doc", do: ["frente", "verso"] },
    { id: "selfie", name: "Selfie", hint: "Seu rosto de frente, sem boné nem óculos escuros.", text: "Seu rosto de frente, sem boné nem óculos escuros.", tipo: "Foto do rosto", icon: "user", photo: true, do: ["selfie"] },
    { id: "endereco", name: "Comprovante de endereço", hint: "Conta de luz, água ou telefone dos últimos três meses.", text: "Conta de luz, água ou telefone dos últimos três meses.", tipo: "Comprovante de endereço", icon: "doc", do: [] },
    { id: "alimentos", name: "Curso de manipulação de alimentos", hint: "O certificado com o seu nome.", text: "Se você já tem o certificado, envie. Algumas lojas pedem.", tipo: "Certificado", icon: "doc", do: [] },
  ],
  empresa: [
    { id: "contrato-social", name: "Contrato social", hint: "A última versão registrada.", text: "A última versão registrada.", tipo: "Contrato social", icon: "doc", do: ["contrato"] },
    { id: "responsavel", name: "Documento do responsável", hint: "RG ou CNH de quem assina pela empresa.", text: "RG ou CNH de quem assina pela empresa.", tipo: "Documento de identidade", icon: "user", do: ["frente", "verso"] },
    { id: "procuracao", name: "Procuração", hint: "Se quem usa a conta não for sócio da empresa.", text: "Só se quem usa a conta não for sócio da empresa.", tipo: "Procuração", icon: "doc", do: ["procuracao"] },
  ],
};
/** Um documento fora da lista também pode ser pedido: o nome escrito no pedido vale como título. */
export const documentoDe = (area, id) => DOCUMENTOS[area].find((d) => d.id === id)
  || { id, name: id, hint: "Com tudo legível.", text: "Com tudo legível.", tipo: id, icon: "doc", do: [] };
/**
 * Recusado por erro de envio, o aprovado de antes volta a valer? É aqui que se diz quais não voltam.
 * A procuração pode ter vencido ou sido revogada: só um envio novo e aprovado vale.
 */
const NAO_VOLTAM = ["procuracao"];
export const voltaAValer = (id) => !NAO_VOLTAM.includes(id);
export const ESTADOS_DOCUMENTO = { ok: "Aprovado", analise: "Em análise", falta: "Opcional, ainda não enviado" };
