import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker.mjs" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "makerscan-lins",
    compatibilityDate: "2026-12-08",
    entrypoint,
    env: { DB: bindings.d1({ id: "c7cee690-5e7e-42c8-b304-80f5fdde85fd", name: "makerscan-lins" }) }
  }
});
