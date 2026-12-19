import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";

// The web version: installable, playable offline, updates itself, and takes
// over saves from the old file copy. Needs `npm run site` first.
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
};
let marker = "";
const server = createServer((request, response) => {
  const path = new URL(request.url, "http://x").pathname;
  const file = path.endsWith("/") ? "index.html" : path.slice(1);
  try {
    let body = readFileSync(join("site", file));
    if (file === "index.html" && marker)
      body = Buffer.from(
        body.toString().replace("</body>", `<i id="v">${marker}</i></body>`),
      );
    response.writeHead(200, {
      "content-type": types[extname(file)] ?? "application/octet-stream",
    });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const home = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const ready = (page) =>
  page.waitForFunction(
    () => document.querySelector("#play")?.disabled === false,
    null,
    { timeout: 30000 },
  );
try {
  // Install pieces and the offline cache.
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(home);
  await ready(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    return (await fetch(link.href)).json();
  });
  assert.equal(manifest.name, "Turbo Tides");
  assert.equal(manifest.icons.length, 3);
  await page.reload();
  await ready(page);
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller));

  // A new version reaches an installed copy on its next online launch.
  marker = "version-two";
  await page.reload();
  await ready(page);
  assert.equal(await page.textContent("#v"), "version-two");

  // With no internet, the last version still opens and plays.
  await context.setOffline(true);
  await page.reload();
  await ready(page);
  assert.equal(await page.textContent("#v"), "version-two");
  await context.setOffline(false);
  assert.deepEqual(errors, []);
  console.log("web: install, update and offline passed");

  // Saves arrive from the old file copy, and never overwrite newer ones.
  const fresh = await browser.newContext();
  const importer = await fresh.newPage();
  const packed = Buffer.from(
    JSON.stringify({ tidesStars: "42", worldBest0_1: "61.20", other: "x" }),
  ).toString("base64");
  await importer.goto(home + "#import=" + packed);
  await ready(importer);
  assert.deepEqual(
    await importer.evaluate(() => [
      localStorage.tidesStars,
      localStorage.worldBest0_1,
      localStorage.other,
      location.hash,
    ]),
    ["42", "61.20", undefined, ""],
  );
  const again = Buffer.from(JSON.stringify({ tidesStars: "3" })).toString(
    "base64",
  );
  await importer.goto("about:blank");
  await importer.goto(home + "#import=" + again);
  await ready(importer);
  assert.equal(await importer.evaluate(() => localStorage.tidesStars), "42");
  console.log("web: save import passed");

  // The old file copy packs its saves and hands them to the web version.
  const local = await browser.newContext();
  const old = await local.newPage();
  const file = pathToFileURL("dist/Turbo-Tides.html").href;
  await old.goto(file);
  await ready(old);
  await old.evaluate(() => {
    localStorage.tidesStars = "17";
    localStorage.tidesPassport = '{"v":1}';
    localStorage.worldBest2_0 = "70.00";
  });
  let landed = "";
  await local.route("https://aaronbenz.github.io/**", (route) => {
    landed = route.request().url();
    return route.fulfill({ body: "<p>ok</p>", contentType: "text/html" });
  });
  await old.goto("about:blank");
  await old.goto(file + "#migrate");
  await old.waitForURL(/aaronbenz\.github\.io/);
  landed = old.url();
  const carried = JSON.parse(
    Buffer.from(landed.split("#import=")[1], "base64").toString(),
  );
  assert.deepEqual(carried, {
    tidesStars: "17",
    tidesPassport: '{"v":1}',
    worldBest2_0: "70.00",
  });
  assert.ok(landed.startsWith("https://aaronbenz.github.io/turbo-tides/"));
  console.log("web: file-copy save handoff passed");
} finally {
  await browser.close();
  server.close();
}
