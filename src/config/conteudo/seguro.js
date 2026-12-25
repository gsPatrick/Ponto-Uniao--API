/** Igual a Insurance.js do front. Nenhum seguro foi contratado: o aviso e os "a definir" ficam até o cliente contratar um. */
import { EMERGENCIA } from "./ajuda.js";

export const COBERTURA_H = 2; // [A] antes e depois da missão
const samu = EMERGENCIA.find((e) => e.id === "samu");
const DEFINIR = "Exemplo, a definir";
export const LUGARES_SEGURO = [{ id: "loja", name: "Na loja" }, { id: "caminho", name: "No caminho" }];
export const SEGURO = {
  valendo: false,
  aviso: "Ainda não está valendo. Nenhum seguro foi contratado.",
  cobre: ["Acidente dentro da loja, durante a missão.", "Acidente no caminho de ida ou de volta.", `De ${COBERTURA_H} horas antes do início até ${COBERTURA_H} horas depois do fim.`],
  naoCobre: ["Missão cancelada ou que você não reservou.", "Desvio do caminho para resolver outra coisa.", "Doença que não veio de um acidente.", "Celular, roupa e outros objetos."],
  passos: [
    `Cuide de você primeiro. Se for grave, ligue ${samu.number}.`, "Avise quem é responsável na loja, ou peça para alguém avisar.", "Guarde fotos, nomes de quem viu e os papéis do atendimento.",
    "Registre o pedido aqui e conte o que aconteceu.", "A seguradora analisa e responde. O prazo ainda será definido.",
  ],
  passoEmpresa: "A pessoa registra o pedido no aplicativo dela.",
  dados: [["Seguradora", DEFINIR], ["Valores", DEFINIR], ["Contato", DEFINIR]],
  nota: "As regras acima são um exemplo. Vale o que estiver no contrato do seguro, quando ele existir.",
};
