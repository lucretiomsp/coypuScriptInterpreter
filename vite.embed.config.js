// The docs embed as one self-contained, minified ES module with a stable name,
// dist/coypu-embed.js, for the docs pages to load with
// <script type="module" src=".../coypu-embed.js">.
// A plain build with a JS entry rather than lib mode: lib mode never minifies ES output fully.
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false, // runs after the site build, into the same dist/
    copyPublicDir: false,
    rollupOptions: {
      input: 'src/embed.js',
      preserveEntrySignatures: 'exports-only',
      output: {
        format: 'es',
        entryFileNames: 'coypu-embed.js',
        inlineDynamicImports: true,
      },
    },
  },
});
