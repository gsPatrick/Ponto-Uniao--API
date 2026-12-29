import { Conta, sequelize } from "../../models/index.js";
import { guardarSenha } from "../../utils/cripto.js";

const TRAVA = 726402; // duas APIs subindo juntas criam um só

/** O primeiro dono, em banco sem ninguém na equipe. Havendo alguém, não cria nem troca a senha: o env não vira uma porta de entrada. Entra vazio, e o primeiro acesso pergunta tudo. */
export async function criarPrimeiroDono({ email, senha }) {
  if (!email || !senha) return "sem-dados";
  const senhaHash = await guardarSenha(senha);
  return sequelize.transaction(async (transaction) => {
    await sequelize.query(`SELECT pg_advisory_xact_lock(${TRAVA})`, { transaction });
    if (await Conta.count({ where: { tipo: "equipe" }, transaction })) return "ja-tem";
    await Conta.create({ tipo: "equipe", email, senhaHash, emailConfirmadoEm: new Date(), duasEtapas: true, donoEquipe: true, preferencias: { guia: "dados" } }, { transaction });
    return "criado";
  });
}
