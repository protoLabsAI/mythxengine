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
  esbuildOptions(options) {
    options.jsx = "automatic";
  },
});
