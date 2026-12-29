// Turns the explorer into a plain website, which any web server can show. Run "npm run build", and find it in site/.
// It holds the same files that serve.ts hands out, but the types are already gone, so the code files end in .js.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { fileFor } from "./serve.ts";

const SITE = new URL("../site/", import.meta.url);
const HOME = "/explorer/index.html"; // This page leads to the lesson, which links to all the others.

/** Every file of the website, by its path. */
export function buildSite(): Map<string, string> {
  const site = new Map<string, string>();
  const visit = (path: string) => {
    if (site.has(nameOf(path))) return;
    const file = fileFor(path);
    if (!file) throw new Error(`${path} is missing.`);
    site.set(nameOf(path), prepare(path, file.content));
    if (file.kind === "text/plain") return; // Code for people to read. It doesn't lead anywhere.
    for (const link of linksIn(file.content)) visit(new URL(link, `http://localhost${path}`).pathname);
  };
  visit(HOME);
  const milestones: { file: string }[] = JSON.parse(fileFor("/trained/milestones.json")!.content);
  for (const file of ["milestones.json", "findings.json", ...milestones.map(({ file }) => file)]) visit(`/trained/${file}`);
  return site;
}

/** The files that a file needs or leads to, including the code that its "See the code" links show. */
export function linksIn(content: string): string[] {
  const files = [...content.matchAll(/(?:from|import|src=|href=)\s*"([^":#]+)[^":]*"/g)].map(([, link]) => link);
  const code = [...content.matchAll(/class="code" href="[^"]+\/blob\/master\/([^"#]+)#/g)].map(([, file]) => `/source/${file}.txt`);
  return [...files, ...code];
}

/** The pages move to the top of the website, so that their addresses are short. */
function nameOf(path: string): string {
  return path.replace(/^\/(explorer\/(?=.*\.html$))?/, "").replace(/\.ts$/, ".js");
}

function prepare(path: string, content: string): string {
  if (path.endsWith(".ts")) return content.replace(/((?:from|import)\s*"\.[^"]+)\.ts"/g, '$1.js"');
  if (path.endsWith(".html")) return content.replace(/(src|href)="([\w-]+\.)(ts|css)"/g, (_, kind, name, end) => `${kind}="explorer/${name}${end === "ts" ? "js" : end}"`);
  return content;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = buildSite();
  rmSync(SITE, { recursive: true, force: true });
  for (const [name, content] of site) {
    const file = new URL(name, SITE);
    mkdirSync(dirname(fileURLToPath(file)), { recursive: true });
    writeFileSync(file, content);
  }
  console.log(`  The website is in site/, with ${site.size} files.`);
}
