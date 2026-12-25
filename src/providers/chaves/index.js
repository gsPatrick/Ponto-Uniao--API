/** WebAuthn: o único lugar que fala com a biblioteca. Rosto ou digital são sempre exigidos (userVerification). */
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { env } from "../../config/env.js";

const TEMPO = 120_000;
const alvo = { expectedOrigin: env.CHAVES_ORIGENS, expectedRPID: env.CHAVES_DOMINIO, requireUserVerification: true };
const lista = (chaves) => chaves.map((c) => ({ id: c.credencial, transports: c.transportes }));

export const opcoesCriar = ({ contaId, usuario, nome, chaves }) => generateRegistrationOptions({
  rpID: env.CHAVES_DOMINIO, rpName: "Ponto União", userID: new Uint8Array(Buffer.from(contaId)), userName: usuario, userDisplayName: nome, timeout: TEMPO,
  excludeCredentials: lista(chaves),
  // platform = o leitor do próprio aparelho. residentKey = entra sem digitar o e-mail.
  authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
});
/** Sem lista de chaves, o aparelho mostra as contas que tem: nada revela quem já é cliente. */
export const opcoesUsar = (chaves) => generateAuthenticationOptions({ rpID: env.CHAVES_DOMINIO, userVerification: "required", timeout: TEMPO, ...(chaves && { allowCredentials: lista(chaves) }) });

export async function conferirNova(resposta, desafio) {
  const { verified, registrationInfo: i } = await verifyRegistrationResponse({ ...alvo, response: resposta, expectedChallenge: desafio });
  if (!verified) return null;
  return { credencial: i.credential.id, chavePublica: Buffer.from(i.credential.publicKey), contador: i.credential.counter, transportes: i.credential.transports ?? [], sincronizada: i.credentialBackedUp };
}
export async function conferirUso(resposta, desafio, chave) {
  const { verified, authenticationInfo: i } = await verifyAuthenticationResponse({
    ...alvo, response: resposta, expectedChallenge: desafio,
    credential: { id: chave.credencial, publicKey: new Uint8Array(chave.chavePublica), counter: Number(chave.contador), transports: chave.transportes },
  });
  return verified ? { contador: i.newCounter, sincronizada: i.credentialBackedUp } : null;
}
