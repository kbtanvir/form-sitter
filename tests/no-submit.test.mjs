// "You submit. Form Sitter never does." No code path may press, key or send anything on a page.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../extension/src", import.meta.url));
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const code = (f) => readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "");
const files = walk(src).filter((f) => /\.(js|ts|tsx)$/.test(f));

const FORBIDDEN = [/\.click\s*\(/, /\.submit\s*\(/, /requestSubmit/, /\bMouseEvent\b/, /\bPointerEvent\b/, /\bKeyboardEvent\b/,
  /\bSubmitEvent\b/, /Event\(\s*["'](submit|click|keydown|keypress|keyup|mousedown|mouseup|pointerdown|pointerup)["']/, /execCommand/];

test("no source file can submit or press anything", () => {
  for (const f of files) for (const rx of FORBIDDEN) assert.doesNotMatch(code(f), rx, `${f} matches ${rx}`);
});

test("the fill script dispatches only input and change", () => {
  const fill = code(join(src, "fill/fill.js"));
  assert.deepEqual([...fill.matchAll(/new\s+\w*Event\(\s*["'](\w+)["']/g)].map((m) => m[1]), ["input", "change"]);
  assert.equal(fill.match(/dispatchEvent/g).length, 2);
});

test("only the scan and fill functions are ever injected", () => {
  const calls = files.flatMap((f) => [...code(f).matchAll(/func:\s*(\w+)/g)].map((m) => m[1]));
  assert.deepEqual(calls.sort(), ["pageFill", "pageScan"]);
});
