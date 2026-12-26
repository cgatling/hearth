import crypto from "node:crypto";
import { isProductionDeployment } from "./session";

const ALGORITHM = "aes-256-gcm";

function getKey(): Buffer {
  if (process.env.TOKEN_ENCRYPTION_KEY) {
    return crypto
      .createHash("sha256")
      .update(process.env.TOKEN_ENCRYPTION_KEY)
      .digest();
  }
  if (isProductionDeployment()) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY is required in production to encrypt OAuth tokens."
    );
  }
  return crypto
    .createHash("sha256")
    .update("hearth-local-dev-key-change-in-production-32b")
    .digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${authTag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted token payload");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    getKey(),
    Buffer.from(ivB64, "base64")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
