/* Stage the web app into www/ for Capacitor.
   The site itself stays at the repo root for GitHub Pages; the APK build
   copies just the three web files (plus any future static assets listed
   here) into www/, which capacitor.config.json points at. www/ is generated
   output and is git-ignored. */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "www");
const files = ["index.html", "app.js", "styles.css"];

mkdirSync(outDir, { recursive: true });
for (const f of files) {
  const src = join(root, f);
  if (!existsSync(src)) {
    console.error(`Missing web file: ${f}`);
    process.exit(1);
  }
  copyFileSync(src, join(outDir, f));
  console.log(`www/${f}`);
}
console.log("Staged web app into www/");
