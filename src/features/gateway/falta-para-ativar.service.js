/** O que falta para ligar o modo automático. A mesma lista na tela do dono e na hora de salvar a regra. Vazia, liga. */
import { CredencialGateway, ParecerGateway, sequelize } from "../../models/index.js";
import { agora, daqui } from "../../utils/relogio.js";

export const TRAVA = 726413;
/** Uma mudança por vez no gateway: ninguém desliga a credencial enquanto outra pessoa liga o automático. */
export const travarGateway = (transaction) => sequelize.query("SELECT pg_advisory_xact_lock(:trava)", { replacements: { trava: TRAVA }, transaction });
export const testeVale = (c, horas) => c.testeOk === true && c.testadaEm > daqui({ minutos: -horas * 60 });
const emHoras = (n) => `${n} ${n === 1 ? "hora" : "horas"}`;
export const QUEM = { advogado: "advogado", contador: "contador", gateway: "Efí" };
/** A última resposta de cada um. */
export async function pareceres(transaction) {
  const linhas = await ParecerGateway.findAll({ order: [["criadoEm", "DESC"], ["id", "ASC"]], transaction });
  return Object.keys(QUEM).map((quem) => linhas.find((l) => l.quem === quem) ?? { quem, ok: false, dia: null, nota: "" });
}
/** `valores`: as regras que passariam a valer. Devolve [{ id, texto }]. */
export async function faltaParaAtivar(valores, transaction) {
  const c = await CredencialGateway.findOne({ where: { situacao: "ativa" }, transaction }), lista = [], falta = (id, texto) => lista.push({ id, texto });
  if (!c) falta("credencial", "Pôr uma credencial para valer.");
  else {
    if (c.certificadoAte <= agora()) falta("certificado", "Trocar o certificado, que venceu.");
    if (!testeVale(c, valores.GATEWAY_TESTE_VALE_H)) falta("teste", `Testar a conexão: o último teste passou de ${emHoras(valores.GATEWAY_TESTE_VALE_H)} ou não deu certo.`);
    if (!c.avisoEm) falta("avisos", "Receber o primeiro aviso da Efí: cadastre o endereço dos avisos.");
    if (!c.finais.chaveComissao) falta("comissao", "Dizer a chave Pix que recebe a comissão do Ponto União.");
  }
  if (valores.FATURA_LIGADA) falta("fatura", "Desligar o pagamento por fatura: no automático, a empresa paga antes.");
  const semOk = (await pareceres(transaction)).filter((p) => !p.ok).map((p) => QUEM[p.quem]);
  if (semOk.length) falta("parecer", `Registrar o ok por escrito: ${semOk.join(", ")}.`);
  return lista;
}
