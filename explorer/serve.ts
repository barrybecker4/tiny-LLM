// Shows the explorer in your browser. Run "npm run explore", then open the address it prints.
// Browsers can't read TypeScript, so this removes the types from each file on its way out. Everything else
// stays as it is, on the same lines, so the browser runs the very same model code as the other programs.

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT = new URL("../", import.meta.url);
/** The only files we hand out: the page, the model, the trained numbers, and the checker that knows the answers. */
const ALLOWED = /^\/(explorer|model|trained)\/[\w-]+\.(html|css|ts|json)$/;
/** The same code as you see it in an editor, with its types, for people to read. */
const SOURCE = /^\/source(\/(explorer|model)\/[\w-]+\.ts)\.txt$/;
const KINDS: Record<string, string> = {
  ".html": "text/html", ".css": "text/css", ".ts": "text/javascript", ".json": "application/json",
};

/** The contents of a file, ready for a browser, or undefined if there is no such file to hand out. */
export function fileFor(path: string): { kind: string; content: string } | undefined {
  const source = path.match(SOURCE)?.[1];
  if (!source && !ALLOWED.test(path) && path !== "/support/checker.ts") return undefined;
  try {
    const content = readFileSync(new URL(`.${source ?? path}`, PROJECT), "utf8");
    if (source) return { kind: "text/plain", content };
    const kind = extname(path);
    return { kind: KINDS[kind], content: kind === ".ts" ? stripTypeScriptTypes(content) : content };
  } catch {
    return undefined;
  }
}

function serve(port: number): void {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    if (pathname === "/") return void response.writeHead(302, { location: "/explorer/lesson.html" }).end();
    const file = fileFor(pathname);
    if (!file) return void response.writeHead(404).end("Not found");
    // "no-cache" makes the browser check for changes, so that reloading the page always shows your latest code.
    response.writeHead(200, { "content-type": `${file.kind}; charset=utf-8`, "cache-control": "no-cache" });
    response.end(file.content);
  });
  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EADDRINUSE") throw error;
    console.error(`Something else is using port ${port}. Try another one, such as: npm run explore ${port + 1}`);
    process.exitCode = 1;
  });
  // Listening on localhost only means that nobody else on your network can connect.
  server.listen(port, "localhost", () => {
    console.log(`\n  The explorer is at http://localhost:${port}\n  Press Ctrl+C to stop it.\n`);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) serve(Number(process.argv[2] ?? 4100));
