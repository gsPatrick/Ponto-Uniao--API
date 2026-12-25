import { invalido } from "../utils/app-error.js";

/** Confere body, params e query com Zod. O controller só lê `req.valido`. Aceita função quando o schema depende da conta. */
export const validar = (schemas) => (req, res, next) => {
  req.valido = {};
  for (const [parte, schema] of Object.entries(typeof schemas === "function" ? schemas(req) : schemas)) {
    const lido = schema.safeParse(req[parte] ?? {});
    if (!lido.success) {
      const [i] = lido.error.issues;
      const campo = String(i.path[0] ?? i.keys?.[0] ?? "");
      const nossa = !/^(Invalid|Unrecognized|Too |Expected)/.test(i.message);
      return next(invalido("dado-invalido", nossa ? i.message : "Confira os dados e tente de novo.", { campo }));
    }
    req.valido[parte] = lido.data;
  }
  next();
};
