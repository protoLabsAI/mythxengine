import { defineConfig } from 'tsup';
import { cpSync } from 'fs';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
  },
  format: ['esm'],
  dts: {
    compilerOptions: {
      composite: false,
      incremental: false,
    },
  },
  sourcemap: true,
  clean: true,
  splitting: false,
  external: ['@langchain/core', 'langfuse'],
  // Copy raw prompt files after build (since clean: true deletes them)
  onSuccess: async () => {
    cpSync('src/raw', 'dist/raw', { recursive: true });
    console.log('Copied raw prompts to dist/raw');
  },
});
