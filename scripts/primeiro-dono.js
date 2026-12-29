/** Roda a cada subida, depois das migrações. Cria o dono com ADMIN_EMAIL e ADMIN_SENHA só enquanto não há ninguém na equipe. */
import { env } from "../src/config/env.js";
import { criarPrimeiroDono } from "../src/features/equipe-donos/primeiro-dono.service.js";
import { sequelize } from "../src/models/index.js";

const DIZ = { criado: "Primeiro dono criado. Pode apagar ADMIN_SENHA do env.", "ja-tem": "A equipe já tem acesso.", "sem-dados": "Sem ADMIN_EMAIL e ADMIN_SENHA: nenhum dono criado." };
try { console.log(DIZ[await criarPrimeiroDono({ email: env.ADMIN_EMAIL, senha: env.ADMIN_SENHA })]); }
catch (e) { console.error("Não deu para criar o primeiro dono:", e.message); process.exitCode = 1; }
await sequelize.close();
