import { defineConfig } from 'vite';

export default defineConfig({
  // Относительные пути — сайт работает и на корне домена, и в подпапке GitHub Pages
  base: './',
  build: {
    target: 'es2020',
    cssTarget: 'chrome100',
    assetsInlineLimit: 2048,
  },
});
