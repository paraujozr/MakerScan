import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

import { copyFileSync } from "node:fs";

export default defineConfig({
  plugins: [cloudflare(), {
    name: "spreadsheet-runtime",
    buildStart() {
      copyFileSync("node_modules/jszip/dist/jszip.min.js","public/jszip.min.js");
    }
  }]
});
