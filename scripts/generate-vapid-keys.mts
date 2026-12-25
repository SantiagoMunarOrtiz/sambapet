import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { generateVapidKeyPair } from "../lib/commerce/web-push";

/**
 * Generates an RFC 8292 ES256 (P-256) VAPID key pair + missing security secrets for Samba Pet Admin.
 * - Never prints private keys or secrets to stdout/logs.
 * - Writes keys directly into `.env.local` (gitignored) when `--write-env-local` is passed,
 *   and prints ONLY the safe public key (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`) to stdout.
 */
const keys = generateVapidKeyPair();
const writeLocal = process.argv.includes("--write-env-local");

if (writeLocal) {
  const envPath = path.join(process.cwd(), ".env.local");
  const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
  const parseCurrent = (key: string): string => {
    const m = existing.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, "m"));
    return (m?.[1] ?? "").trim();
  };

  const updates: Record<string, string> = {
    ADMIN_SESSION_SECRET:
      parseCurrent("ADMIN_SESSION_SECRET") || crypto.randomBytes(32).toString("hex"),
    TOTP_ENCRYPTION_KEY:
      parseCurrent("TOTP_ENCRYPTION_KEY") || crypto.randomBytes(32).toString("hex"),
    CRON_SECRET:
      parseCurrent("CRON_SECRET") || crypto.randomBytes(32).toString("hex"),
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
    VAPID_PRIVATE_KEY: keys.privateKey,
    VAPID_SUBJECT: parseCurrent("VAPID_SUBJECT") || "mailto:notificaciones@sambapet.co",
  };
  const seen = new Set<string>();
  const lines = existing ? existing.split(/\r?\n/) : [];
  const nextLines = lines.map((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (m && m[1] && Object.prototype.hasOwnProperty.call(updates, m[1])) {
      seen.add(m[1]);
      return `${m[1]}=${updates[m[1]]}`;
    }
    return line;
  });
  if (Object.keys(updates).some((k) => !seen.has(k))) {
    nextLines.push("");
    nextLines.push("# SAMBA PET S.A.S. — Seguridad MFA, Cron y Web Push (Copiar a Vercel)");
  }
  for (const [k, v] of Object.entries(updates)) {
    if (!seen.has(k)) nextLines.push(`${k}=${v}`);
  }
  fs.writeFileSync(envPath, `${nextLines.join("\n").replace(/\n+$/, "")}\n`, "utf8");
  process.stdout.write(
    `Variables generadas y guardadas en .env.local (gitignored; valores privados ocultos en consola).\nNEXT_PUBLIC_VAPID_PUBLIC_KEY=${keys.publicKey}\n`,
  );
} else {
  process.stdout.write(
    [
      "Par VAPID ES256 generado en memoria para Samba Pet Admin.",
      `NEXT_PUBLIC_VAPID_PUBLIC_KEY=${keys.publicKey}`,
      "VAPID_PRIVATE_KEY=[OCULTA — usa 'npm run push:generate-vapid -- --write-env-local' para guardarla en .env.local sin imprimirla en consola]",
      "VAPID_SUBJECT=mailto:notificaciones@sambapet.co",
      "",
    ].join("\n"),
  );
}
