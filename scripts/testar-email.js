/** Confere o SMTP do .env e manda e-mails de exemplo. Uso: npm run email:teste -- voce@site.com [modelo ou "todos"] */
import { env } from "../src/config/env.js";
import { conferirEmail, enviarEmail, fecharEmail } from "../src/providers/email/index.js";
import { EXEMPLOS_EMAIL } from "../src/templates/email/exemplos.js";
import { montarEmail } from "../src/utils/email-html.js";

const [para, modelo = "codigo-cadastro"] = process.argv.slice(2);
const AJUDA = { EAUTH: "Usuário ou senha recusados. Alguns serviços pedem uma senha de aplicativo.", EDNS: "SMTP_HOST não existe. Confira o endereço.", ENOTFOUND: "SMTP_HOST não existe. Confira o endereço.", ETIMEDOUT: "O servidor não respondeu. Confira a porta, ou se a sua rede bloqueia SMTP.", ECONNECTION: "Não conectou. Confira endereço e porta.", ESOCKET: "Não conectou. Confira endereço, porta e certificado.", ETLS: "O servidor não aceitou conexão segura nesta porta.", EENVELOPE: "O servidor recusou o remetente ou o destino. O remetente precisa ser do seu domínio." };
const sair = (texto) => { console.error(texto); process.exitCode = 1; };
const lista = modelo === "todos" ? EXEMPLOS_EMAIL : EXEMPLOS_EMAIL.filter((x) => x.modelo === modelo).slice(0, 1);
if (!para?.includes("@")) sair("Diga para quem: npm run email:teste -- voce@site.com");
else if (env.EMAIL_MODO !== "smtp") sair("Ponha EMAIL_MODO=smtp e preencha SMTP_* no .env.");
else if (!lista.length) sair(`Modelo desconhecido. Use: ${[...new Set(EXEMPLOS_EMAIL.map((x) => x.modelo))].join(", ")}`);
else try {
  await conferirEmail();
  console.log("Conexão e senha certas.");
  for (const x of lista) { const m = montarEmail(x.modelo, x.dados); await enviarEmail({ para, ...m, assunto: `[Teste] ${m.assunto}` }); console.log(`Aceito pelo servidor: ${m.assunto}`); }
  console.log("Confira a caixa de entrada e o spam.");
} catch (e) { sair(`${AJUDA[e.code] ?? "Não deu certo."}\n(${e.code ?? e.name}: ${e.message})`); } finally { fecharEmail(); }
