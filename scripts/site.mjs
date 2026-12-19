// Assemble the web version: the single-file game plus install/offline pieces.
import { cpSync, mkdirSync, rmSync, copyFileSync } from "node:fs";
rmSync("site", { recursive: true, force: true });
mkdirSync("site");
copyFileSync("dist/Turbo-Tides.html", "site/index.html");
cpSync("pwa", "site", { recursive: true });
console.log("site/ ready: index.html, manifest, service worker, icons");
