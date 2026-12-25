/** Abre o .p12 para dizer, na hora de enviar, se ele serve. A chave privada não sai daqui. */
import { Duplex } from "node:stream";
import { TLSSocket, createSecureContext } from "node:tls";
import { invalido } from "../../utils/app-error.js";
import { agora } from "../../utils/relogio.js";
import { CERTIFICADO_MAX } from "./gateway.constants.js";

const erro = (texto, campo = "certificado") => invalido("certificado", texto, { campo });
/** O Node não lê .p12 direto, mas uma ponta TLS sem rede mostra o certificado que ela usaria. */
function abrir(pfx, passphrase) {
  const ponta = new TLSSocket(new Duplex({ read() {}, write(a, b, fim) { fim(); } }), { isServer: true, secureContext: createSecureContext({ pfx, passphrase }) });
  try { return ponta.getCertificate(); } finally { ponta.destroy(); }
}
export function lerCertificado(base64, senha = "") {
  const pfx = Buffer.from(base64, "base64");
  if (!pfx.length || pfx.length > CERTIFICADO_MAX) throw erro("Envie o arquivo .p12 que a Efí gerou.");
  let c;
  try { c = abrir(pfx, senha); } catch (e) {
    if (/mac verify/i.test(e.message)) throw erro(senha ? "A senha do certificado não confere." : "Este certificado tem senha. Digite a senha dele.", "senhaCertificado");
    if (/unsupported/i.test(e.message)) throw erro("O certificado usa um formato antigo. Gere outro na Efí, ou converta como está no passo a passo.");
    throw erro("Não deu para abrir o certificado. Envie o arquivo .p12 que a Efí gerou.");
  }
  if (!c?.valid_to) throw erro("O arquivo não tem um certificado dentro.");
  const [de, ate] = [new Date(c.valid_from), new Date(c.valid_to)];
  if (ate <= agora()) throw erro("Este certificado já venceu. Gere outro na Efí.");
  if (de > agora()) throw erro("Este certificado ainda não começou a valer.");
  return { de, ate, digital: c.fingerprint256.replaceAll(":", "").slice(-8).toLowerCase() };
}
