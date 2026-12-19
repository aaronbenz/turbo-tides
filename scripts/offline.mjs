import { readFileSync, writeFileSync } from "node:fs";
const read = (path) => readFileSync("dist" + path, "utf8");
// Three.js uses class static blocks (Safari 16.4+). Its blocks only tag the
// prototype, so a static field (Safari 14.1+) does the same job; everything
// else in the bundle already reads in Safari 15, the WebGL 2 floor.
const legacy = (js) => {
  let n = 0;
  const out = js.replace(
    /static\{(this\.prototype\.\w+=!0)\}/g,
    (_, body) => `static __tt${n++}=(${body});`,
  );
  if (/static\{/.test(out)) throw Error("Unlowered class static block");
  return out;
};
const html = read("/index.html")
  .replace(
    /<link rel="stylesheet" href="([^"]+)">/g,
    (_, path) =>
      "<style>" +
      read(path).replace(
        /url\((\/[^)]+\.(woff2?))\)/g,
        (_, file, format) =>
          "url(data:font/" +
          format +
          ";base64," +
          readFileSync("dist" + file).toString("base64") +
          ")",
      ) +
      "</style>",
  )
  .replace(
    /<script type="module" src="([^"]+)"><\/script>/g,
    (_, path) =>
      '<script type="module">' +
      legacy(read(path)).replaceAll("</script", "<\\/script") +
      "</script>",
  );
if (html.includes('src="/_astro/') || html.includes('href="/_astro/'))
  throw Error("Unbundled asset");
writeFileSync("dist/Turbo-Tides.html", html);
