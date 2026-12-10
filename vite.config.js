// The site: the Playground (index.html) and the docs embed demo (embed-demo.html).
// Relative base, so the build works under any GitHub Pages path.
// `npm run build` then adds the standalone coypu-embed.js (vite.embed.config.js) to dist/.
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        demo: 'embed-demo.html',
        examples: 'examples.html',
      },
    },
  },
});
