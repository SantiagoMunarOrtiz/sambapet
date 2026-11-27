import { register } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const loaderCode = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = ${JSON.stringify(process.cwd())};

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/cache" || specifier === "next/headers" || specifier === "next/navigation" || specifier === "next/server") {
    return nextResolve(specifier + ".js", context);
  }
  if (specifier.startsWith("@/")) {
    const target = path.join(rootDir, specifier.slice(2));
    if (fs.existsSync(target + ".ts")) {
      return nextResolve(pathToFileURL(target + ".ts").href, context);
    }
    if (fs.existsSync(target + ".tsx")) {
      return nextResolve(pathToFileURL(target + ".tsx").href, context);
    }
    if (fs.existsSync(path.join(target, "index.ts"))) {
      return nextResolve(pathToFileURL(path.join(target, "index.ts")).href, context);
    }
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !path.extname(specifier) && context.parentURL) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const candidate = path.resolve(parentDir, specifier + ".ts");
    if (fs.existsSync(candidate)) {
      return nextResolve(pathToFileURL(candidate).href, context);
    }
  }
  return nextResolve(specifier, context);
}
`;

register(
  `data:text/javascript;base64,${Buffer.from(loaderCode, "utf8").toString("base64")}`,
  pathToFileURL(path.join(process.cwd(), "package.json")),
);
