/** Um aparelho com Face ID de mentira e assinatura de verdade (ES256), no formato do WebAuthn. */
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

const sha = (v) => createHash("sha256").update(v).digest();
const b64 = (v) => Buffer.from(v).toString("base64url");
const cab = (tipo, n) => (n < 24 ? Buffer.from([(tipo << 5) | n]) : n < 256 ? Buffer.from([(tipo << 5) | 24, n]) : Buffer.from([(tipo << 5) | 25, n >> 8, n & 255]));
function cbor(v) {
  if (typeof v === "number") return v >= 0 ? cab(0, v) : cab(1, -1 - v);
  if (typeof v === "string") return Buffer.concat([cab(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (Buffer.isBuffer(v)) return Buffer.concat([cab(2, v.length), v]);
  return Buffer.concat([cab(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
}
export function aparelhoFalso({ site = "http://localhost:3010", dominio = "localhost", rosto = true } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const id = randomBytes(20);
  let conta;
  const dados = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin: site, crossOrigin: false }));
  const autenticador = (extra = 0) => Buffer.concat([sha(dominio), Buffer.from([1 | (rosto ? 4 : 0) | 0x18 | extra]), Buffer.alloc(4)]); // contador 0, como nos aparelhos da Apple
  const base = { id: b64(id), rawId: b64(id), type: "public-key", clientExtensionResults: { credProps: { rk: true } }, authenticatorAttachment: "platform" };
  return {
    id: b64(id), configurar: (o) => { if ("rosto" in o) rosto = o.rosto; if (o.site) site = o.site; },
    criar(opcoes) {
      conta = opcoes.user.id;
      const { x, y } = publicKey.export({ format: "jwk" });
      const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x, "base64url")], [-3, Buffer.from(y, "base64url")]]));
      const auth = Buffer.concat([autenticador(0x40), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]);
      return { ...base, response: { clientDataJSON: b64(dados("webauthn.create", opcoes.challenge)), attestationObject: b64(cbor(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", auth]]))), transports: ["internal", "hybrid"], publicKeyAlgorithm: -7 } };
    },
    usar(opcoes) {
      const [cliente, auth] = [dados("webauthn.get", opcoes.challenge), autenticador()];
      return { ...base, response: { clientDataJSON: b64(cliente), authenticatorData: b64(auth), signature: b64(sign("sha256", Buffer.concat([auth, sha(cliente)]), privateKey)), userHandle: conta } };
    },
  };
}
