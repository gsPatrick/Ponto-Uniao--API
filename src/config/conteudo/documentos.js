/** Os iniciais de cada área; os textos e a lista mudam no painel (chave `documentos`). `photo`: só foto; sem ele, foto ou PDF. `do`: arquivos do cadastro que já valem por este documento. */
export const DOCUMENTOS_INICIAIS = {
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
/** O que o painel não muda: o desenho e os arquivos do cadastro que valem por ele. */
const ESTRUTURA = Object.fromEntries(Object.values(DOCUMENTOS_INICIAIS).flat().map((d) => [d.id, { icon: d.icon, do: d.do }]));
/** Os que o cadastro sempre pediu, com arquivo próprio. */
export const DO_CADASTRO = Object.fromEntries(Object.entries(DOCUMENTOS_INICIAIS).map(([area, l]) => [area, l.filter((d) => d.do.length).map((d) => d.id)]));
/**
 * Sempre exigidos, e o painel não muda: o documento com foto e a selfie provam que a pessoa existe e é quem diz ser. Sem eles, alguém entraria
 * na loja com o nome de outro, ou um menor de idade passaria: a idade mínima (IDADE_MINIMA) é conferida contra esse documento.
 */
export const SEMPRE_EXIGIDOS = { autonomo: ["identidade", "selfie"], empresa: ["responsavel"] };
export const EXIGENCIA = { exigido: "Exigido", opcional: "Opcional", desligado: "Desligado" };
/** Como cada um começa: exigido no cadastro, ou opcional. */
export const exigenciaInicial = (area, id) => (DO_CADASTRO[area].includes(id) ? "exigido" : "opcional");
/** Os papéis de arquivo deste documento no cadastro. O criado no painel tem um só. */
export const papeisDoDocumento = (id) => (ESTRUTURA[id]?.do.length ? ESTRUTURA[id].do : [`doc:${id}`]);
const montar = ({ id, nome, ajuda, texto, tipo, soFoto, uso }) => ({ id, name: nome, hint: ajuda, text: texto, tipo, ...(soFoto && { photo: true }), icon: "doc", do: [], ...ESTRUTURA[id], exigido: uso === "exigido", ligado: uso !== "desligado" });
/** Os documentos de agora, também os desligados. Trocam sozinhos quando a equipe publica (conteudo-atual.service.js). */
export const DOCUMENTOS = { autonomo: DOCUMENTOS_INICIAIS.autonomo.map((d) => ({ ...d, exigido: d.do.length > 0, ligado: true })), empresa: DOCUMENTOS_INICIAIS.empresa.map((d) => ({ ...d, exigido: d.do.length > 0, ligado: true })) };
export const aplicarDocumentos = (valor) => { for (const area of Object.keys(DOCUMENTOS)) DOCUMENTOS[area].splice(0, Infinity, ...valor[area].map(montar)); };
/** Para as telas: só os ligados. */
export const documentosNaTela = (valor) => Object.fromEntries(Object.entries(valor).map(([area, l]) => [area, l.filter((d) => d.uso !== "desligado").map((d) => { const { ligado: _, ...resto } = montar(d); return resto; })]));
/** Um documento fora da lista também pode ser pedido: o nome escrito no pedido vale como título. */
export const documentoDe = (area, id) => DOCUMENTOS[area].find((d) => d.id === id)
  || { id, name: id, hint: "Com tudo legível.", text: "Com tudo legível.", tipo: id, icon: "doc", do: [] };
/**
 * Recusado por erro de envio, o aprovado de antes volta a valer? É aqui que se diz quais não voltam.
 * A procuração pode ter vencido ou sido revogada: só um envio novo e aprovado vale.
 */
const NAO_VOLTAM = ["procuracao"];
export const voltaAValer = (id) => !NAO_VOLTAM.includes(id);
/** Destes depende quem publica: a procuração, e o contrato social que valida o sócio (documentos/procuracao.service.js). Quem os derruba espera quem já publicava. */
export const LIBERAM_PUBLICAR = ["procuracao", "contrato-social"];
export const ESTADOS_DOCUMENTO = { ok: "Aprovado", analise: "Em análise", falta: "Opcional, ainda não enviado" };
