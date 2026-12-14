// Convertit sources/guide-utilisation-{fr,ar}.html en guide-utilisation-{fr,ar}.pdf (Chromium via Playwright).
// Usage : NODE_PATH=<dossier global de playwright> node pdf.mjs
import { createRequire } from "node:module";
import { readdirSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "packs");
const browser = await chromium.launch();
const page = await browser.newPage();
let n = 0;
for (const d of readdirSync(root)) {
  for (const lang of ["fr", "ar"]) {
    const src = join(root, d, "sources", `guide-utilisation-${lang}.html`);
    if (!existsSync(src)) continue;
    await page.goto("file://" + src);
    await page.pdf({ path: join(root, d, `guide-utilisation-${lang}.pdf`), format: "A4", printBackground: true, margin: { top: "12mm", bottom: "12mm", left: "10mm", right: "10mm" } });
    n++;
  }
}
await browser.close();
console.log("pdf", n);
