// @ts-check
import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

// https://astro.build/config
export default defineConfig({
  site: "https://mvisi.dev/",
  // Astro 7 defaults to "jsx", which drops the whitespace between inline
  // elements on separate lines that our templates rely on.
  compressHTML: true,
  integrations: [mdx(), sitemap(), react()],
  vite: { plugins: [tailwindcss()] },
});
