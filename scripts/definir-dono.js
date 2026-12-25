/**
 * npm run equipe:dono -- email@dominio.com
 * Faz de uma conta da equipe a dona. Só roda no servidor, por quem já tem acesso a ele: é assim que nasce o primeiro dono, e a saída se o único perder a conta.
 * Fica na auditoria, e todos os donos recebem um e-mail.
 */
import { avisarDonos, gravarDono } from "../src/features/equipe-donos/equipe-donos.service.js";
import { sequelize } from "../src/models/index.js";
import { email as campoEmail } from "../src/utils/campos.js";

try {
  const email = campoEmail.parse(process.argv[2]);
  const c = await gravarDono({ email }, true);
  if (c) await avisarDonos("A equipe tem um novo dono", `${email} agora pode mexer no gateway de pagamento. A mudança veio do servidor.`);
  console.log(c ? "Pronto: esta conta agora é dona." : "Esta conta já era dona. Nada mudou.");
} catch (e) {
  console.error("Não deu para definir:", e.issues?.[0]?.message || e.message);
  process.exitCode = 1;
}
await new Promise((r) => setTimeout(r, 2000)); // o e-mail sai depois de gravado; se não der tempo, a API manda da fila
await sequelize.close();
