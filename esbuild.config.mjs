import esbuild from "esbuild";

const isWatch = process.argv.includes("--watch");

const ctx = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  outfile: "src/main.js", // output goes to src/
  platform: "browser",
  target: "es2020",
  format: "cjs",
  external: ["obsidian"],
  sourcemap: "inline",
});

if (isWatch) {
  await ctx.watch();
  console.log("👀 Watching for changes...");
} else {
  await ctx.rebuild();
  await ctx.dispose();
  console.log("🚀 Build complete");
}
