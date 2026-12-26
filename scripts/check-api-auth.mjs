import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const API_DIR = path.join(ROOT, "src", "app", "api");
const ROUTES_CONFIG_PATH = path.join(ROOT, "src", "lib", "auth-routes.json");
const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

const authRoutes = JSON.parse(fs.readFileSync(ROUTES_CONFIG_PATH, "utf8"));
const OPTED_OUT = new Set([
  ...(authRoutes.publicPaths || []),
  ...(authRoutes.secretAuthPaths || []),
]);

function walk(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full));
    } else if (entry.name === "route.ts" || entry.name === "route.js") {
      results.push(full);
    }
  }
  return results;
}

function toRoutePath(filePath) {
  const rel = path.relative(path.join(ROOT, "src", "app"), path.dirname(filePath));
  return "/" + rel.split(path.sep).join("/");
}

const files = walk(API_DIR).sort();
const failures = [];
let checkedHandlers = 0;

for (const file of files) {
  const routePath = toRoutePath(file);
  if (OPTED_OUT.has(routePath)) continue;

  const source = fs.readFileSync(file, "utf8");
  const relFile = path.relative(ROOT, file).split(path.sep).join("/");

  const fnExportRegex = new RegExp(
    `export\\s+(?:async\\s+)?function\\s+(${HTTP_METHODS.join("|")})\\b`,
    "g"
  );
  for (const match of source.matchAll(fnExportRegex)) {
    failures.push(`${relFile}: exported function ${match[1]} is not wrapped in withAuth(...)`);
  }

  const constExportRegex = new RegExp(
    `export\\s+const\\s+(${HTTP_METHODS.join("|")})\\s*=\\s*([^\\n]+)`,
    "g"
  );
  for (const match of source.matchAll(constExportRegex)) {
    const method = match[1];
    const rhs = match[2].trim();
    checkedHandlers += 1;
    if (!/^withAuth\b/.test(rhs)) {
      failures.push(`${relFile}: exported const ${method} is not wrapped in withAuth(...)`);
    }
  }
}

if (failures.length > 0) {
  console.error("API auth check failed:");
  for (const msg of failures) {
    console.error(`  - ${msg}`);
  }
  console.error(
    "\nWrap each protected handler with `withAuth(...)` from `@/lib/session`,\n" +
      "or explicitly opt the route out in `src/lib/auth-routes.json`."
  );
  process.exit(1);
}

console.log(
  `OK: Checked ${checkedHandlers} protected API handler(s); all use withAuth(...) (opted-out routes listed in src/lib/auth-routes.json).`
);
