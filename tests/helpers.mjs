import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");

export function loadLib() {
  const ctx = { console, Intl, URL, setTimeout, clearTimeout, AbortController, fetch: (...a) => globalThis.fetch(...a) };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ["constants.js", "money.js", "industries.js", "engine.js", "generic-parser.js", "parsers.js", "api.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, "src/lib", f), "utf8"), ctx, { filename: f });
  }
  return ctx.UVDC;
}

export function fixtureDoc(name, url) {
  const html = fs.readFileSync(path.join(ROOT, "tests/fixtures", name), "utf8");
  return new JSDOM(html, { url }).window.document;
}

export function htmlDoc(html, url) {
  return new JSDOM(html, { url }).window.document;
}
