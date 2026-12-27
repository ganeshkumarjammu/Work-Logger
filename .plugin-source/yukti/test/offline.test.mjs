// The shipped file must have no way to send anything anywhere, and no way to run code it didn't ship with.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync("main.js", "utf8");
const css = readFileSync("styles.css", "utf8");

test("no network, no remote code, no clipboard or disk access outside the vault", () => {
  const banned = [
    /\bfetch\s*\(/, /requestUrl/, /XMLHttpRequest/, /WebSocket/, /EventSource/, /sendBeacon/, /RTCPeerConnection/, /importScripts/, /\bimport\s*\(/,
    /\beval\s*\(/, /new Function/, /https?:\/\//, /createElement\(\s*["'](script|iframe|img|link)/, /createEl\(\s*["'](script|iframe|img|link|a)["']/,
    /window\.open/, /\.src\s*=/, /innerHTML/, /navigator\.clipboard/, /localStorage/, /indexedDB/,
  ];
  for (const b of banned) assert.equal(b.test(js), false, `found ${b}`);
  const required = [...js.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(required)], ["obsidian"]);
});

test("styles load nothing from outside", () => {
  assert.equal(/url\s*\(|@import/.test(css), false);
});

test("nothing about the person or the computer that built it is inside", () => {
  const manifest = readFileSync("manifest.json", "utf8");
  for (const [name, text] of [["main.js", js], ["styles.css", css], ["manifest.json", manifest]]) {
    // Disk paths, home folders, addresses, and a source map (which carries the whole source and its paths).
    for (const b of [/\b[A-Za-z]:[\\/]{1,2}(Users|x\d)/i, /\/(Users|home)\/[a-z]/i, /[\w.+-]+@[\w-]+\.(com|org|net|in|io)\b/i, /sourceMappingURL/]) assert.equal(b.test(text), false, `${name}: ${b}`);
  }
});

test("no side door: no workers, no other programs, no opening of pages, no logging of your notes", () => {
  const banned = [/new (Shared)?Worker/, /BroadcastChannel/, /postMessage/, /serviceWorker/, /location\s*\.\s*(href|assign|replace)/, /(obsidian|mailto|wss?|ftp|file):\/?\//, /openWithDefaultApp|openExternal|showInFolder/, /child_process|\bprocess\.(env|exec)/, /insertAdjacentHTML|outerHTML|document\.write/, /document\.cookie|sessionStorage/, /console\.\w+\(/, /atob\(|fromCharCode/];
  for (const b of banned) assert.equal(b.test(js), false, `found ${b}`);
});

test("fields that don't apply are hidden in the routine window", () => {
  assert.match(css, /\.th-quick \.th-hidden\s*{\s*display:\s*none/);
});
