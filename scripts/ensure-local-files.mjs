import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Ensures macOS iCloud Drive ("Optimize Mac Storage") does not leave 0-byte
 * or dataless source code files before building or starting the server.
 * Never overwrites valid local brand logos or sequence frames.
 */
try {
  const out = execFileSync(
    "find",
    [
      "app",
      "components",
      "lib",
      "prisma",
      "tests",
      "public/brand",
      "public/images",
      "public/sequence",
      "-type",
      "f",
      "-flags",
      "+dataless",
    ],
    { encoding: "utf8" },
  );
  const files = out
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const rel of files) {
    const full = path.resolve(process.cwd(), rel);
    try {
      const content = fs.readFileSync(full);
      const tmp = `${full}.local_tmp`;
      fs.writeFileSync(tmp, content);
      fs.renameSync(tmp, full);
    } catch {
      // Ignore if unreadable
    }
  }
} catch {
  // Non-macOS or no dataless files
}
