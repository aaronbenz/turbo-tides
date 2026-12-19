import { readFileSync, writeFileSync } from "node:fs";
const read = (path) => readFileSync("dist" + path, "utf8");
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
      read(path).replaceAll("</script", "<\\/script") +
      "</script>",
  );
if (html.includes('src="/_astro/') || html.includes('href="/_astro/'))
  throw Error("Unbundled asset");
writeFileSync("dist/Turbo-Tides.html", html);
