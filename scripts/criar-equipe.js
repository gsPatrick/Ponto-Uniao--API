/** npm run equipe:criar -- email@dominio.com   A senha é digitada na hora e não aparece em lugar nenhum. */
import { createInterface } from "node:readline";
import { Conta, sequelize } from "../src/models/index.js";
import { guardarSenha } from "../src/utils/cripto.js";
import { email as campoEmail, senhaNova } from "../src/utils/campos.js";

const perguntar = (texto) => new Promise((ok) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl.question(texto, (v) => { rl.close(); console.log(); ok(v); });
  rl._writeToOutput = () => {}; // não mostra o que é digitado
});
try {
  const email = campoEmail.parse(process.argv[2]);
  const senha = senhaNova.parse(await perguntar("Senha (8 ou mais): "));
  await Conta.create({ tipo: "equipe", email, senhaHash: await guardarSenha(senha), emailConfirmadoEm: new Date(), duasEtapas: true, preferencias: { guia: "dados" } });
  console.log("Conta da equipe criada. O código de entrada chega por e-mail.");
} catch (e) {
  console.error("Não deu para criar:", e.issues?.[0]?.message || (e.name === "SequelizeUniqueConstraintError" ? "este e-mail já é da equipe." : e.message));
  process.exitCode = 1;
}
await sequelize.close();
