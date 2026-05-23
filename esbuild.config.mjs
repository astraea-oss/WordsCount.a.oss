import esbuild from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const isWatch = process.argv.includes("--watch");
const projectDir = dirname(fileURLToPath(import.meta.url));

const ctx = await esbuild.context({
  entryPoints: [join(projectDir, "src/main.ts")],
  bundle: true,
  outfile: join(projectDir, "src/main.js"),
  platform: "browser",
  target: "es2020",
  format: "cjs",
  external: ["obsidian"],
  sourcemap: "inline",
});

if (isWatch) {
  await ctx.watch();
  console.log("Watching for changes...");
} else {
  await ctx.rebuild();
  await ctx.dispose();
  console.log("Build complete");
}
