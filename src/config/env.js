/** Único lugar que lê process.env. Falta algo? A API nem sobe. */
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: process.env.NODE_ENV === "test" ? ".env.test" : ".env", quiet: true });

const chave = z.string().refine((v) => Buffer.from(v, "base64").length === 32, "precisa ter 32 bytes em base64");
const vapid = (bytes) => z.string().default("").refine((v) => !v || Buffer.from(v, "base64url").length === bytes, `precisa ter ${bytes} bytes em base64url`);
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(3333),
  APP_API_PREFIX: z.string().startsWith("/").default("/api"),
  DATABASE_URL: z.string().startsWith("postgres"),
  DATABASE_SSL: z.enum(["sim", "nao"]).default("nao"),
  DATABASE_POOL: z.coerce.number().int().min(1).default(10),
  TAREFAS_NA_API: z.enum(["sim", "nao"]).default("sim"),
  PEDIDOS_JUNTOS: z.coerce.number().int().min(10).default(500),
  WEB_ORIGENS: z.string().default("").transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  PROXIES: z.coerce.number().int().min(0).default(0),
  CHAVE_DADOS: chave,
  CHAVE_BUSCA: chave,
  // Domínio das chaves de acesso (Face ID, digital). Trocar depois invalida todas.
  CHAVES_DOMINIO: z.string().regex(/^[a-z0-9.-]+$/, "só o domínio, sem https://").default("localhost"),
  CHAVES_ORIGENS: z.string().default("").transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  EMAIL_MODO: z.enum(["registro", "smtp", "caixa"]).default("registro"),
  EMAIL_RESPOSTA: z.email().or(z.literal("")).default(""),
  SMTP_HOST: z.string().trim().default(""), SMTP_USUARIO: z.string().default(""), SMTP_SENHA: z.string().default(""),
  SMTP_PORTA: z.preprocess((v) => v || 587, z.coerce.number().int().min(1).max(65535)),
  // A assinatura do domínio, quando o servidor de envio é nosso: a chave privada (PEM) em base64. A pública fica no DNS, em <seletor>._domainkey.
  DKIM_CHAVE: z.string().trim().default("").refine((v) => !v || /^-----BEGIN (RSA )?PRIVATE KEY-----/.test(Buffer.from(v, "base64").toString("utf8")), "precisa ser a chave privada em base64"),
  DKIM_SELETOR: z.string().regex(/^[a-z0-9-]+$/).default("pu1"),
  EMAIL_REMETENTE: z.string().default("Ponto União <nao-responda@exemplo.com>"),
  // Notificação no celular. Sem as chaves, a API sobe e o envio fica desligado.
  VAPID_PUBLICA: vapid(65), VAPID_PRIVADA: vapid(32),
  VAPID_CONTATO: z.string().regex(/^(mailto:|https:\/\/)/, "comece com mailto: ou https://").or(z.literal("")).default(""),
  // manual: a equipe recebe e paga pela própria conta, e registra no painel.
  PAGAMENTOS_MODO: z.enum(["simulado", "manual"]).default("simulado"),
  // Onde a API atende na internet. A Efí manda os avisos para cá. Vazio: não dá para cadastrar o endereço, nem ligar o automático.
  API_PUBLICA: z.string().trim().regex(/^(https:\/\/[a-z0-9.-]+(:\d+)?)?$/, "comece com https:// e termine sem barra").default(""),
  PAGAMENTOS_SEGREDO: z.string().min(32).optional(),
  // local: pasta neste computador. r2: Cloudflare R2, em bucket fechado.
  ARQUIVOS_MODO: z.enum(["local", "r2"]).default("local"),
  ARQUIVOS_PASTA: z.string().default("./armazenamento"),
  R2_ACCOUNT_ID: z.string().trim().regex(/^([0-9a-f]{32})?$/, "são 32 letras e números, em Account ID no painel do R2").default(""),
  R2_ACCESS_KEY_ID: z.string().trim().default(""), R2_SECRET_ACCESS_KEY: z.string().trim().default(""),
  R2_BUCKET_NAME: z.string().trim().regex(/^([a-z0-9][a-z0-9-]{1,61}[a-z0-9])?$/, "só letras minúsculas, números e traço").default(""),
  // Só para bucket com jurisdição (eu, us): o endereço muda. Vazio monta sozinho.
  R2_ENDPOINT: z.string().trim().regex(/^(https:\/\/[^/]+\.r2\.cloudflarestorage\.com|http:\/\/127\.0\.0\.1:\d+)?$/, "use https://<conta>.<jurisdição>.r2.cloudflarestorage.com, sem barra no fim").default(""),
  /** Só na carga: cada envio espera este tempo e não sai do computador. */
  ENVIO_FINGIDO_MS: z.coerce.number().int().min(0).default(0),
  // O primeiro dono, só em banco sem ninguém na equipe (scripts/primeiro-dono.js). Depois de criado, não servem para mais nada.
  ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email().max(80).or(z.literal(""))).default(""),
  ADMIN_SENHA: z.string().max(200).refine((v) => !v || v.length >= 8, "use pelo menos 8 caracteres").default(""),
  LOG_NIVEL: z.enum(["fatal", "error", "warn", "info", "debug", "silent"]).default("info"),
}).superRefine((v, ctx) => {
  // Em produção ninguém receberia o código de confirmação.
  if (v.NODE_ENV === "production" && v.EMAIL_MODO === "registro") ctx.addIssue({ code: "custom", path: ["EMAIL_MODO"], message: "produção exige smtp, ou caixa enquanto não há servidor de e-mail" });
  if (v.EMAIL_MODO === "smtp") {
    const casa = v.SMTP_HOST === "127.0.0.1" || /^[a-z0-9][a-z0-9_-]*$/i.test(v.SMTP_HOST); // sem ponto: esta máquina ou um serviço da rede interna
    for (const nome of ["SMTP_HOST", ...(casa ? [] : ["SMTP_USUARIO", "SMTP_SENHA"])]) if (!v[nome]) ctx.addIssue({ code: "custom", path: [nome], message: "obrigatório com EMAIL_MODO=smtp" });
    if (!/@/.test(v.EMAIL_REMETENTE) || /@exemplo\.com/.test(v.EMAIL_REMETENTE)) ctx.addIssue({ code: "custom", path: ["EMAIL_REMETENTE"], message: "use um endereço do seu domínio" });
  }
  if (v.NODE_ENV === "production" && v.PAGAMENTOS_MODO === "simulado") ctx.addIssue({ code: "custom", path: ["PAGAMENTOS_MODO"], message: "produção exige manual ou um fornecedor de pagamento" });
  if (v.ARQUIVOS_MODO === "r2") {
    for (const nome of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"]) if (!v[nome]) ctx.addIssue({ code: "custom", path: [nome], message: "obrigatório com ARQUIVOS_MODO=r2" });
    const daqui = v.R2_ENDPOINT.startsWith("http://");
    if (v.NODE_ENV === "test" && !daqui) ctx.addIssue({ code: "custom", path: ["R2_ENDPOINT"], message: "teste nunca fala com o R2 de verdade" });
    if (v.NODE_ENV === "production" && daqui) ctx.addIssue({ code: "custom", path: ["R2_ENDPOINT"], message: "produção exige https" });
  }
  if (!v.VAPID_PUBLICA !== !v.VAPID_PRIVADA) ctx.addIssue({ code: "custom", path: ["VAPID_PRIVADA"], message: "as duas chaves ou nenhuma" });
  if (v.VAPID_PUBLICA && !v.VAPID_CONTATO) ctx.addIssue({ code: "custom", path: ["VAPID_CONTATO"], message: "obrigatório com as chaves" });
  if (v.NODE_ENV === "production" && v.CHAVES_DOMINIO === "localhost") ctx.addIssue({ code: "custom", path: ["CHAVES_DOMINIO"], message: "produção exige o domínio do site" });
});

const lido = schema.safeParse(process.env);
if (!lido.success) {
  // Só o nome da variável e o motivo: o valor pode ser segredo.
  console.error(`Configuração inválida:\n${lido.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`).join("\n")}\nVeja src/documentacao/ENV_REFERENCE.md`);
  process.exit(1);
}
export const env = Object.freeze({ ...lido.data, CHAVES_ORIGENS: lido.data.CHAVES_ORIGENS.length ? lido.data.CHAVES_ORIGENS : lido.data.WEB_ORIGENS, producao: lido.data.NODE_ENV === "production", teste: lido.data.NODE_ENV === "test" });
