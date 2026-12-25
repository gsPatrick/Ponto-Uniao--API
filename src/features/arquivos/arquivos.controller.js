import * as arquivos from "./arquivos.service.js";

export const enviar = async (req, res) => res.json(await arquivos.receber(req.conta, req.valido.params.id, req.body));
export const abrir = async (req, res) => {
  const { mime, conteudo } = await arquivos.abrir(req.conta, req.valido.params.id, req.ip);
  res.set({ "Content-Type": mime, "Content-Disposition": "inline", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox; default-src 'none'" }).send(conteudo);
};
