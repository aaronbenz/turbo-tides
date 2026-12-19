// Read-only instrumentation for reproducing cup failures; never shipped.
import { build } from "vite";
import { readFile, writeFile, unlink } from "node:fs/promises";
export async function createCupDiagnostics() {
  const entry = new URL("../src/game.js", import.meta.url).pathname;
  const file = new URL(
    `../dist/Cup-diagnostics-${process.pid}.html`,
    import.meta.url,
  );
  const result = await build({
    configFile: false,
    logLevel: "error",
    plugins: [
      {
        name: "cup-state-probe",
        transform(code, id) {
          if (id !== entry) return;
          return (
            code +
            `\nglobalThis.cupProbe = () => ({
        mode, course, time:race.time, length:race.length, assist:race.assist,
        keys:[...keys], gas:held(...drivingKeys.gas),
        steer:+held(...drivingKeys.right)-held(...drivingKeys.left),
        player:Object.fromEntries(["d","x","v","vx","heading","yaw","wheel","spin","recover","restart","parked","slowUntil","shrinkUntil","immune","zone","height","item"].map(key=>[key,race.player[key]]))
      });
      globalThis.cupHistory=[];
      let progress=null;
      setInterval(()=>{
        const state=cupProbe();
        cupHistory.push(state); if(cupHistory.length>120)cupHistory.shift();
        if(state.mode!=="race"||!state.gas){progress=null;return;}
        if(!progress||progress.course!==state.course||Math.abs(state.player.d-progress.player.d)>1||state.time<progress.time)progress=state;
        else if(state.time-progress.time>20&&!globalThis.cupStall)globalThis.cupStall=state;
      },250);`
          );
        },
      },
    ],
    build: {
      write: false,
      minify: true,
      lib: { entry, formats: ["es"] },
      rollupOptions: { output: { codeSplitting: false } },
    },
  });
  const code = (Array.isArray(result) ? result[0] : result).output.find(
    (file) => file.type === "chunk",
  ).code;
  const html = (
    await readFile(new URL("../dist/Turbo-Tides.html", import.meta.url), "utf8")
  ).replace(
    /<script type="module">[\s\S]*?<\/script>/,
    () =>
      '<script type="module">' +
      code.replaceAll("</script", "<\\/script") +
      "</script>",
  );
  await writeFile(file, html);
  return { url: file.href, dispose: () => unlink(file).catch(() => {}) };
}
