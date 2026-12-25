/** O que cada escolha de Configurações ainda liga, para a tela só oferecer o que existe. Vai em GET /v1/config: só os canais, sem nenhum texto. */
import { AVISOS, CANAIS_AVISO } from "../../config/conteudo/avisos.js";
import { TIPOS } from "./avisos.constants.js";
import { ligado } from "./avisos-textos.service.js";

const juntar = (listas) => Object.keys(CANAIS_AVISO).filter((c) => listas.some((l) => l.includes(c)));
/**
 * { autonomo: { canais, escolhas: { perto: { canais, obrigatorio } } }, empresa }. Sem canal nenhum, a equipe desligou todos os avisos daquela escolha.
 * `obrigatorio`: tem aviso de segurança, dinheiro ou dados pessoais. Esse fica no sino, mesmo desligado. O WhatsApp não aparece: ainda não há por onde enviar.
 */
export const avisosNaTela = (valor) => Object.fromEntries(Object.entries(TIPOS).map(([area, tipos]) => {
  const dela = Object.entries(AVISOS).filter(([, a]) => [area, "todos"].includes(a.area)).map(([id, a]) => ({
    escolha: tipos[a.tipo]?.escolha, fixo: !!a.fixo, canais: Object.keys(CANAIS_AVISO).filter((c) => ligado(id, valor, c)),
  }));
  const quais = [...new Set(Object.values(tipos).map((t) => t.escolha).filter(Boolean))];
  // No sino, a escolha da pessoa só mexe nos que não são obrigatórios.
  const canais = juntar(dela.map((a) => (a.fixo ? a.canais.filter((c) => c !== "sino") : a.canais)));
  return [area, { canais, escolhas: Object.fromEntries(quais.map((e) => { const l = dela.filter((a) => a.escolha === e); return [e, { canais: juntar(l.map((a) => a.canais)), obrigatorio: l.some((a) => a.fixo && a.canais.includes("sino")) }]; })) }];
}));
