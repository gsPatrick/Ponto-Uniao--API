/** O que vale em produção hoje: o Ponto União recebe e paga pela própria conta, e a equipe registra no painel. Daqui não sai dinheiro. */
import { naoExiste, naoPermitido } from "../../utils/app-error.js";

export const manual = {
  nome: "manual",
  esperaEquipe: true,
  async criarCobranca({ metodo }) {
    if (metodo !== "pix") throw naoPermitido("so-pix", "Por enquanto, só dá para pagar por Pix.");
    // Não há código: a chave de quem recebe vem das regras do painel, e pode estar vazia.
    return { codigo: "", qr: null };
  },
  consultarCobranca: async () => ({ situacao: "aberta", centavos: null, em: null }),
  enviarPix: async () => ({ situacao: "enviando", motivo: "", em: null }),
  // Nunca "desconhecido": essa resposta manda enviar de novo.
  consultarPix: async () => ({ situacao: "enviando", motivo: "", em: null }),
  /** Sem banco, ninguém tem o que avisar: a porta fica fechada. */
  lerAviso() { throw naoExiste("Este endereço não existe na API."); },
};
