# Source of Yukti and Day Logger

- `yukti/` and `day-logger/` (Day Logger): strict TypeScript, no libraries in the built file.
- `shared/`: code both use. Keep the three folders side by side. Work OS Logger uses `bloom.ts` (the flower) from here too.

```
cd yukti          # or day-logger
npm ci               # the only step that needs the internet; it fetches the build tools
npm run build        # makes main.js and styles.css
npm test             # rules, every line it writes, and the check that nothing can reach the network
```

Then copy `main.js`, `styles.css` and `manifest.json` into `.obsidian/plugins/<name>/`. Never copy `data.json` to someone else.
