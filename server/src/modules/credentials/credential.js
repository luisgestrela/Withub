import { SignJWT } from "jose";

export const LICENSE_CODE = /^WH-[0-9]{4}-[0-9A-Z]{6}$/;
export const verifyUrlFor = (appUrl, code) => `${appUrl}/verificar/${encodeURIComponent(code)}`;

// Monta a credencial no formato Open Badges 3.0 / W3C Verifiable Credential 2.0.
// Só dados públicos: titular (nome), projeto (título), código, data e quem aprovou.
export function buildCredential({ code, holderName, projectTitle, issuedAt, approvedBy = [], issuerUrl, appUrl }) {
  const verifyUrl = verifyUrlFor(appUrl, code);
  return {
    "@context": [
      "https://www.w3.org/ns/credentials/v2",
      "https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json",
    ],
    id: verifyUrl,
    type: ["VerifiableCredential", "OpenBadgeCredential"],
    issuer: { id: issuerUrl, type: ["Profile"], name: "WitHub", url: appUrl },
    validFrom: new Date(issuedAt).toISOString(),
    name: `Licença WitHub ${code}`,
    credentialSubject: {
      type: ["AchievementSubject"],
      name: holderName,
      identifier: [{ type: "IdentityObject", identityHash: code, identityType: "identifier", hashed: false }],
      achievement: {
        id: `${verifyUrl}#projeto`,
        type: ["Achievement"],
        achievementType: "Project",
        name: projectTitle,
        description: "Projeto STEAM avaliado e aprovado por mentor na plataforma WitHub.",
        criteria: {
          narrative: approvedBy.length
            ? `Aprovado por ${approvedBy.join(", ")}.`
            : "Aprovado por mentor do WitHub.",
        },
      },
    },
    evidence: [{ id: verifyUrl, type: ["Evidence"], name: "Página de verificação do WitHub" }],
  };
}

// Assina a credencial como JWT (VC-JOSE: o payload é a própria credencial), EdDSA/Ed25519.
export async function signCredential(credential, key) {
  return new SignJWT(credential)
    .setProtectedHeader({ alg: "EdDSA", kid: key.kid, typ: "vc+jwt", cty: "vc" })
    .setIssuer(credential.issuer.id)
    .setJti(credential.id)
    .setIssuedAt()
    .sign(key.privateKey);
}
