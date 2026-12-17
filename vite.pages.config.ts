import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Static build used by GitHub Pages (and any plain file host).
 *
 * The race itself is a client-only canvas app, so it can ship without the
 * Nitro/SSR server used by `vite.config.ts`. `base` must match the repository
 * sub-path, because project pages are served from
 * `https://<user>.github.io/<repo>/`.
 */
export default defineConfig(() => ({
  base: process.env.PAGES_BASE ?? "/blacklist-run/",
  publicDir: "public",
  plugins: [tailwindcss(), react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    outDir: "dist-pages",
    emptyOutDir: true,
    rollupOptions: {
      input: fileURLToPath(new URL("./pages/index.html", import.meta.url)),
    },
  },
  preview: { host: "127.0.0.1", port: 4179, strictPort: true },
}));
