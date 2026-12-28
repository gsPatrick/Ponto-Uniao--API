/** No lugar do servidor de e-mail: a mensagem fica guardada, cifrada, e a pessoa lê em /caixa-de-entrada. */
import { sequelize } from "../../config/database.js";
import { cifrarTexto } from "../../utils/cripto.js";
import { log } from "../../utils/log.js";
import { agora } from "../../utils/relogio.js";

const TIPO = { autonomo: "autonomo", empresa: "gestor", equipe: "equipe" };

/** De quem é. Quem manda costuma dizer a conta; sem isso, a do mesmo e-mail naquela área. Nunca só pelo endereço: outra pessoa pode ter criado uma conta com ele. */
async function donoDe({ conta, para, area }) {
  if (conta) return conta;
  if (!TIPO[area]) return null;
  const [[c]] = await sequelize.query("SELECT id FROM contas WHERE email = :para AND tipo = :tipo AND excluida_em IS NULL", { replacements: { para, tipo: TIPO[area] } });
  return c?.id ?? null;
}
export async function guardarNaCaixa({ id, para, assunto, texto, html, conta, area, codigo = "", venceEm = null }) {
  const contaId = await donoDe({ conta, para, area });
  if (!contaId) return void log.warn({ email: id }, "e-mail sem conta: não aparece na caixa de entrada");
  const conteudo = cifrarTexto(JSON.stringify({ para, assunto, texto, html, codigo, venceEm }));
  // Mandada de novo pela fila, é a mesma mensagem. A conta que acabou de sumir não tem caixa.
  await sequelize.query(`INSERT INTO caixa_mensagens (id, conta_id, conteudo_cifrado, criado_em)
    SELECT :id, c.id, :conteudo, :em FROM contas c WHERE c.id = :contaId ON CONFLICT (id) DO NOTHING`, { replacements: { id, contaId, conteudo, em: agora() } });
}
