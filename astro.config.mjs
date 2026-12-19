import { defineConfig } from "astro/config";
// Safari 15 is the oldest browser with the WebGL 2 the 3D track needs; build
// the scripts and styles so it (and matching Chrome/Firefox) can read them.
const legacy = { target: "safari15", cssTarget: "safari15" };
export default defineConfig({
  devToolbar: { enabled: false },
  vite: { build: legacy, environments: { client: { build: legacy } } },
});
