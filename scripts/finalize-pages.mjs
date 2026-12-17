import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Vite keeps the HTML entry where it was authored (`pages/index.html`).
 * GitHub Pages needs it at the artifact root, plus a 404 fallback so any
 * unknown path still boots the single-page game.
 */
const outDir = "dist-pages";
const nested = join(outDir, "pages");
const target = join(outDir, "index.html");

try {
  await rename(join(nested, "index.html"), target);
} catch {
  // Already flat (e.g. a re-run after a partial build).
}

await rm(nested, { recursive: true, force: true });
await copyFile(target, join(outDir, "404.html"));
await writeFile(join(outDir, ".nojekyll"), "");

const html = await readFile(target, "utf8");
if (!html.includes('id="root"')) {
  throw new Error("dist-pages/index.html lost its #root mount point");
}

await mkdir(outDir, { recursive: true });
console.log("[pages] static build ready in dist-pages/");
