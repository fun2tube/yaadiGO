// Production entry point: Next on an inside port, the page cache on the
// public one. See scripts/page-cache.mjs for what is and isn't stored.

import http from "node:http";
import { spawn } from "node:child_process";
import { createPageCache } from "./page-cache.mjs";

const PORT = Number(process.env.PORT || 3000);
const NEXT_PORT = Number(process.env.NEXT_INTERNAL_PORT || 3001);
const enabled = process.env.PAGE_CACHE !== "0";

const next = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(NEXT_PORT)], {
  stdio: "inherit",
  env: { ...process.env, PORT: String(NEXT_PORT) },
});
next.on("exit", (code) => process.exit(code ?? 1));
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => next.kill(sig));

const cache = createPageCache({ upstreamPort: NEXT_PORT, enabled });
const server = http.createServer((req, res) => {
  cache.handle(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});
server.keepAliveTimeout = 65_000;
server.listen(PORT, "0.0.0.0", () => console.log(`page cache ${enabled ? "on" : "off"} on :${PORT} -> next :${NEXT_PORT}`));
