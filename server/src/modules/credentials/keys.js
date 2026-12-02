import crypto from "node:crypto";
import { calculateJwkThumbprint } from "jose";
import { config } from "../../core/config.js";

// Chave Ed25519 das credenciais. Aceita PEM PKCS#8 ou JWK privada (JSON).
// A chave privada só existe no servidor; a pública vai para /.well-known/jwks.json.
export async function loadSigningKey(raw = config.credentialSigningKey) {
  if (!raw) return null;
  const text = raw.trim();
  const privateKey = text.startsWith("{")
    ? crypto.createPrivateKey({ key: JSON.parse(text), format: "jwk" })
    : crypto.createPrivateKey(text);
  if (privateKey.asymmetricKeyType !== "ed25519") throw new Error("CREDENTIAL_SIGNING_KEY precisa ser uma chave Ed25519.");
  const publicJwk = crypto.createPublicKey(privateKey).export({ format: "jwk" });
  const kid = await calculateJwkThumbprint(publicJwk);
  return { privateKey, kid, publicJwk: { ...publicJwk, kid, alg: "EdDSA", use: "sig" } };
}

let cached;
export function signingKey() {
  cached ||= loadSigningKey().catch((err) => { cached = undefined; throw err; });
  return cached;
}

export async function jwks() {
  const key = await signingKey();
  return { keys: key ? [key.publicJwk] : [] };
}
