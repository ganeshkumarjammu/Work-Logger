import esbuild from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const prod = process.argv[2] === "production";

await esbuild.build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  format: "cjs",
  target: "es2020",
  platform: "browser",
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
  outfile: "main.js",
  sourcemap: prod ? false : "inline",
  minify: prod,
  logLevel: "info",
});

// styles.css is made from the shared parts plus this plugin's own. Edit src/styles.css, not styles.css.
writeFileSync("styles.css", `${readFileSync("../shared/shared.css", "utf8")}\n${readFileSync("src/styles.css", "utf8")}`);
