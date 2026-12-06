// Gera o par de chaves Ed25519 das credenciais.
// Uso: cd server && node scripts/generate-credential-key.js
// Copie a linha CREDENTIAL_SIGNING_KEY=... para o .env (ou para a variável no Render).
// Guarde a chave com cuidado: trocá-la invalida a verificação das credenciais já emitidas
// (a menos que a chave antiga continue publicada no JWKS).
import crypto from "node:crypto";

const { privateKey } = crypto.generateKeyPairSync("ed25519");
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
console.log(`CREDENTIAL_SIGNING_KEY="${pem.trim().replace(/\n/g, "\\n")}"`);
