import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/motion/index.ts", "src/icons/index.ts"],
  format: ["esm"],
  dts: {
    compilerOptions: {
      composite: false,
      incremental: false,
    },
  },
  clean: true,
  sourcemap: true,
  external: ["react", "react-dom", "framer-motion"],
  // esbuild strips "use client" from module tops (after bundling it's a
  // bare expression statement with no effect), so Next.js consumers could
  // not import components from RSC files (#616). Re-emit it as a banner —
  // esbuild prepends `banner.js` to EVERY emitted output file, code-split
  // chunks included, so the whole dist graph is marked as a client
  // boundary. The directive is inert outside RSC bundlers (a plain string
  // expression), so node consumers of the generator/icons entries are
  // unaffected. Guarded by src/__tests__/use-client-dist.test.ts, which
  // walks all dist JS and asserts the directive leads each file.
  banner: {
    js: '"use client";',
  },
  esbuildOptions(options) {
    options.jsx = "automatic";
  },
});
